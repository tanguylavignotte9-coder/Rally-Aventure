// Serveur du jeu : fichiers statiques + WebSocket. À exposer avec un tunnel Cloudflare.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Race } from './race.js';
import { bilan } from './bilan.js';
import { COURSE, RYTHME_ALERTES } from '../shared/regles.js';
import { abonner, desabonner, prevenir, joignables, CLE_PUBLIQUE } from './alertes.js';
import { SUJETS, delaiReponse } from '../shared/dilemmes.js';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FCONF = path.join(RACINE, 'config.json');
const conf = { port: 8080, codeAdmin: crypto.randomBytes(4).toString('hex'), heureDepart: COURSE.heureDepart }; // pas de règle du jeu ici : le fichier, écrit au premier lancement, figerait l'ancienne valeur
if (fs.existsSync(FCONF)) Object.assign(conf, JSON.parse(fs.readFileSync(FCONF, 'utf8')));
else fs.writeFileSync(FCONF, JSON.stringify(conf, null, 2));
if (process.env.PORT) conf.port = +process.env.PORT;
if (process.env.CODE_ADMIN) conf.codeAdmin = process.env.CODE_ADMIN;

// ---- Fichiers statiques ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const DOSSIERS = [['/shared/', path.join(RACINE, 'shared')], ['/three/', path.join(RACINE, 'node_modules/three/build')], ['/', path.join(RACINE, 'client')]];
const cache = new Map();
const serveur = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/') p = '/index.html';
  const [pre, dir] = DOSSIERS.find(([a]) => p.startsWith(a)), f = path.join(dir, p.slice(pre.length));
  if (!f.startsWith(dir + path.sep) || (req.method !== 'GET' && req.method !== 'HEAD')) { res.writeHead(404).end(); return; }
  fs.stat(f, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Introuvable'); return; }
    const etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, h = { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, h).end(); return; }
    let c = cache.get(f);
    if (!c || c.etag !== etag) { const brut = fs.readFileSync(f); c = { etag, brut, gz: zlib.gzipSync(brut) }; cache.set(f, c); }
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (gz) h['Content-Encoding'] = 'gzip';
    res.writeHead(200, h).end(req.method === 'HEAD' ? undefined : gz ? c.gz : c.brut);
  });
});

// ---- Course en cours ----
let race;
const clients = new Set(), salon = []; // salon : messages des joueurs, gardés d'une course à l'autre
const envoyer = (ws, o) => { if (ws.readyState === 1) ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };
const tous = (o) => { const s = JSON.stringify(o); for (const c of clients) envoyer(c, s); };
function prochainDepart() {
  const [h, m] = String(conf.heureDepart).split(':').map(Number), d = new Date(); d.setHours(h || 0, m || 0, 0, 0);
  while (d - Date.now() < 3600e3) d.setDate(d.getDate() + 1);
  return +d;
}
let derniere = null;
function nouvelleCourse(seed = crypto.randomInt(1, 2 ** 31)) {
  derniere = race?.resultat() ?? derniere;
  race = new Race({ seed, longueurKm: COURSE.longueurKm, onEvent: (e) => { tous({ t: 'evt', e }); alerterEvenement(e); }, onPhase: () => publier(), onQuestion: (c, d) => alerter(c, d) });
  race.departPrevu = prochainDepart(); publier();
  for (const j of joignables()) if (!regarde(j)) prevenir(j, { titre: 'Nouvelle course', texte: `De ${race.route.depart} à ${race.route.arrivee}. Les inscriptions sont ouvertes.`, sujet: 'nouvelle' }, 6 * 3600, 'nouvelle');
}
/** Le joueur a-t-il le jeu sous les yeux, sur l'un de ses appareils ? */
const regarde = (joueur) => { for (const c of clients) if (c.joueur === joueur && !c.cache) return true; return false; };
/** Prévient le téléphone d'un joueur absent qu'une décision l'attend, s'il a encore le temps d'y répondre. */
function alerter(c, d) {
  const reste = delaiReponse(d, race.t, c.s); if (regarde(c.joueur) || (reste !== null && reste / race.vitesse < COURSE.alerteMin)) return;
  prevenir(c.joueur, { titre: 'Décision à prendre', texte: `Ton équipage t’attend : ${SUJETS[d.genre]}.`, sujet: d.genre }, reste === null ? 900 : reste / race.vitesse, 'decision');
}
const dernieres = new Map(); // « genre joueur » → dernière alerte : les incidents et les messages ne doivent pas harceler
function alerterCalme(joueur, genre, message) {
  const k = `${genre} ${joueur}`, t = Date.now(); if (regarde(joueur) || t - (dernieres.get(k) ?? 0) < RYTHME_ALERTES.calme * 1000) return;
  dernieres.set(k, t); prevenir(joueur, { ...message, sujet: genre }, 3600, genre);
}
/** Événement de course : prévient le joueur concerné s'il ne regarde pas. */
function alerterEvenement(e) {
  const j = race?.cars[e.id]?.joueur; if (!j || regarde(j)) return;
  if (e.type === 'arrivee' && race.cars[e.id].etat === 'fini') { if (race.phase === 'course') prevenir(j, { titre: 'Ta voiture est arrivée !', texte: 'Ton bilan t’attend.', sujet: 'arrivee' }, 6 * 3600, 'arrivee'); }
  else if (e.type === 'incident') alerterCalme(j, 'incident', { titre: e.qui, texte: `${e.txt[0].toUpperCase()}${e.txt.slice(1)} (km ${e.km}).` });
}
let departAnnonce = null;
function alerterDepart() {
  const reste = race.departPrevu - Date.now(); if (race.phase !== 'inscription' || reste > RYTHME_ALERTES.avance * 1000 || reste < 0 || departAnnonce === race.departPrevu) return; departAnnonce = race.departPrevu;
  for (const j of joignables()) if (!regarde(j)) prevenir(j, { titre: `Départ dans ${Math.max(1, Math.round(reste / 60e3))} min`, texte: race.inscrits.has(j) ? 'Tu peux encore ajuster ta voiture et ton plan.' : 'Tu n’es pas encore inscrit à cette course.', sujet: 'depart' }, reste / 1000, 'depart');
}
function etatPour(ws) {
  const x = ws.joueur && race.inscrits.get(ws.joueur), c = ws.joueur && race.cars.find((q) => q.joueur === ws.joueur);
  return { t: 'course', ...race.meta(), fil: [...race.fil.slice(-80), ...salon].sort((a, b) => a.quand - b.quand), moi: ws.joueur ?? null, admin: !!ws.admin, inscription: x ?? null, plan: c?.plan ?? x?.plan ?? null, monId: c?.id ?? null, cleAlertes: CLE_PUBLIQUE, maintenant: Date.now(), derniere, presents: presents() };
}
const presents = () => [...new Set([...clients].map((c) => c.joueur).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
const direPresents = () => tous({ t: 'presents', L: presents() });
const publier = () => { for (const c of clients) envoyer(c, etatPour(c)); };

// ---- Comptes (en mémoire pendant le développement) ----
const comptes = new Map(), jetons = new Map();
const hacher = (code, sel) => crypto.scryptSync(code, sel, 32, { N: 4096 });
function connexion(ws, m) {
  if (m.jeton && jetons.has(m.jeton)) { ws.joueur = jetons.get(m.jeton); return { jeton: m.jeton }; }
  if (m.jeton) return { perime: true };
  const pseudo = String(m.pseudo ?? '').trim(), code = String(m.code ?? '');
  if (!/^[\p{L}\p{N} _.-]{2,18}$/u.test(pseudo)) return { erreur: 'Pseudo : 2 à 18 lettres ou chiffres.' };
  if (code.length < 4 || code.length > 64) return { erreur: 'Code secret : au moins 4 caractères.' };
  if ((ws.essais = (ws.essais || 0) + 1) > 12) return { erreur: 'Trop d’essais. Recharge la page.' };
  const k = pseudo.toLowerCase(); let c = comptes.get(k);
  if (m.creer && c) return { erreur: 'Ce pseudo est déjà pris. Choisis-en un autre, ou connecte-toi s’il est à toi.' };
  if (!m.creer && !c) return { erreur: 'Aucun compte à ce nom. Vérifie le pseudo ou crée un compte.' };
  if (!c) { if (comptes.size > 200) return { erreur: 'Trop de comptes.' }; const sel = crypto.randomBytes(16); comptes.set(k, (c = { pseudo, sel, h: hacher(code, sel) })); }
  else if (!crypto.timingSafeEqual(c.h, hacher(code, c.sel))) return { erreur: 'Code secret incorrect.' };
  const jeton = crypto.randomBytes(24).toString('hex'); jetons.set(jeton, c.pseudo); ws.joueur = c.pseudo;
  return { jeton };
}

let essaisAdmin = 0; setInterval(() => (essaisAdmin = 0), 60e3).unref();
function commandeAdmin(ws, m) {
  if (m.cmd === 'code') {
    if (++essaisAdmin > 10) return 'Trop d’essais, attends une minute.';
    const a = Buffer.from(String(m.code ?? '').padEnd(64).slice(0, 64)), b = Buffer.from(conf.codeAdmin.padEnd(64).slice(0, 64));
    ws.admin = a.length === b.length && crypto.timingSafeEqual(a, b); envoyer(ws, etatPour(ws)); return ws.admin ? null : 'Code incorrect.';
  }
  if (!ws.admin) return 'Réservé à l’organisateur.';
  if (m.cmd === 'lancer') { const d = new Date(), h = Number.isFinite(m.heure) ? Math.min(23.99, Math.max(0, m.heure)) : d.getHours() + d.getMinutes() / 60; race.lancer(h); }
  else if (m.cmd === 'programmer') { if (Number.isFinite(m.date) && m.date > Date.now()) race.departPrevu = m.date; else return 'Choisis une date à venir.'; }
  else if (m.cmd === 'vitesse') race.vitesse = Math.min(120, Math.max(1, +m.v || 1));
  else if (m.cmd === 'nouvelle') nouvelleCourse();
  publier(); return null;
}

const wss = new WebSocketServer({ server: serveur, path: '/ws', maxPayload: 32 * 1024 });
wss.on('connection', (ws) => {
  if (clients.size >= 100) { ws.close(1013); return; }
  clients.add(ws); ws.vivant = true; ws.quota = 40;
  ws.on('pong', () => (ws.vivant = true)); ws.on('close', () => { clients.delete(ws); if (ws.joueur) direPresents(); }); ws.on('error', () => {});
  envoyer(ws, etatPour(ws));
  ws.on('message', (data, binaire) => {
    if (binaire || --ws.quota < 0) return;
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    let err = null, ok = null;
    try {
      if (m.t === 'login') { const r = connexion(ws, m); if (r.erreur || r.perime) envoyer(ws, { t: 'refus', txt: r.erreur ?? null }); else { envoyer(ws, { t: 'jeton', jeton: r.jeton, pseudo: ws.joueur }); envoyer(ws, etatPour(ws)); direPresents(); } }
      else if (m.t === 'admin') err = commandeAdmin(ws, m);
      else if (m.t === 'visible') ws.cache = !m.oui;
      else if (!ws.joueur) err = 'Connecte-toi d’abord.';
      else if (m.t === 'alertes') { if (m.abonnement) { err = abonner(ws.joueur, m.abonnement, !!m.essai, m.genres); if (!err && m.essai) ok = 'C’est réglé. Une alerte d’essai arrive.'; } else desabonner(m.adresse); }
      else if (m.t === 'inscrire') { err = race.inscrire(ws.joueur, m); if (!err) { ok = 'Inscription enregistrée.'; publier(); } }
      else if (m.t === 'desinscrire') { race.desinscrire(ws.joueur); publier(); }
      else if (m.t === 'plan') { err = race.majPlan(ws.joueur, m.plan); if (!err) { ok = 'Plan transmis à l’équipage.'; envoyer(ws, etatPour(ws)); } }
      else if (m.t === 'ordre') { err = race.ordreJoueur(ws.joueur, m); if (!err) { ok = 'Consigne transmise.'; const d = race.detail(ws.joueur); if (d) envoyer(ws, d); } }
      else if (m.t === 'chat') { const txt = String(m.txt ?? '').trim().slice(0, 200); if (txt) { const e = { t: Math.round(race.t), quand: Date.now(), id: null, qui: ws.joueur, txt, type: 'chat', km: null }; salon.push(e); if (salon.length > 100) salon.shift(); tous({ t: 'evt', e }); for (const j of joignables()) if (j !== ws.joueur) alerterCalme(j, 'message', { titre: ws.joueur, texte: txt }); } }
    } catch (e) { console.error(e); err = 'Demande invalide.'; }
    if (err) envoyer(ws, { t: 'info', niveau: 'erreur', txt: err }); else if (ok) envoyer(ws, { t: 'info', niveau: 'ok', txt: ok });
  });
});

// ---- Horloges ----
let avant = performance.now(), envoi = 0;
setInterval(() => {
  const now = performance.now(), dt = (now - avant) / 1000; avant = now;
  race.avancer(dt);
  if (race.phase === 'course' && now >= envoi) {
    envoi = Math.max(envoi + 1000 / COURSE.envois, now - 20); // cadence tenue en moyenne, même si l'horloge du système est grossière
    const b = race.instantane(); for (const c of clients) if (c.readyState === 1 && c.bufferedAmount < 65536) c.send(b); }
}, 8);
setInterval(() => {
  for (const c of clients) c.quota = Math.min(40, c.quota + 10);
  alerterDepart();
  if (race.phase === 'inscription' && race.departPrevu && Date.now() >= race.departPrevu) {
    if (race.inscrits.size) { const d = new Date(race.departPrevu); race.lancer(d.getHours() + d.getMinutes() / 60); } else { race.departPrevu = prochainDepart(); publier(); }
  }
  if (race.phase === 'fin' && Date.now() - race.finReelle > COURSE.entracte * 3600e3) nouvelleCourse();
  if (race.phase === 'inscription') return;
  tous(race.live());
  for (const j of race.inscrits.keys()) { const r = race.presence(j, regarde(j)); if (r) for (const c of clients) if (c.joueur === j && !c.cache) envoyer(c, r); }
  for (const c of clients) if (c.joueur) { const d = race.detail(c.joueur); if (d) envoyer(c, d); }
  const nouveau = race.cleSuivi(); let suivi = null; for (const c of clients) if (c.joueur && c.suivi !== nouveau) { c.suivi = nouveau; envoyer(c, (suivi ??= JSON.stringify(race.suivi()))); }
  const finis = race.cars.filter((c) => c.etat === 'fini').length, cle = `${race.seed} ${finis}`; // le bilan se complète à chaque nouvelle arrivée
  if (finis) for (const c of clients) if (c.joueur && c.bilan !== cle + c.joueur) { const b = bilan(race, c.joueur); if (b) { c.bilan = cle + c.joueur; envoyer(c, b); } }
}, 1000);
setInterval(() => { for (const c of clients) { if (!c.vivant) { c.terminate(); continue; } c.vivant = false; c.ping(); } }, 30e3);

nouvelleCourse(process.env.GRAINE ? +process.env.GRAINE : undefined);
const adresse = `http://localhost:${conf.port}`;
/** Avec --ouvrir (lanceur Windows), affiche le jeu dans le navigateur par défaut. */
function ouvrirNavigateur() {
  if (!process.argv.includes('--ouvrir')) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', adresse]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [adresse]];
  spawn(cmd, args, { stdio: 'ignore', windowsHide: true }).on('error', () => console.log(`Ouvre ${adresse} dans ton navigateur.`));
}
wss.on('error', () => {}); // déjà traité par le serveur HTTP
serveur.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Le port ${conf.port} est déjà utilisé : le jeu tourne sans doute déjà dans une autre fenêtre.\nSinon, change "port" dans config.json.`);
  ouvrirNavigateur(); setTimeout(() => process.exit(1), 1000);
});
serveur.listen(conf.port, () => { console.log(`Rally-Aventure : ${adresse}\nCode organisateur : ${conf.codeAdmin} (modifiable dans config.json)`); ouvrirNavigateur(); });
