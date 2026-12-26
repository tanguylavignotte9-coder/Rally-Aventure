// Point d'entrée : connexion, état partagé, onglets.
import { COURSE } from '/shared/regles.js';
import { buildRoute, racingLine, empreinte } from '/shared/route.js';
import { h, toast, duree, heure } from '/util.js';
import { vueParcours } from '/ui/parcours.js';
import { vuePreparer } from '/ui/preparer.js';
import { vueDirect } from '/ui/direct.js';
import { vueCourse } from '/ui/course.js';
import { vueWiki } from '/ui/wiki.js';
import { enAttente } from '/ui/dilemmes.js';
import { dialogueAlertes, reprendreAlertes } from '/ui/alertes.js';
import { installerSon } from '/ui/son.js';
import { preparerImage } from '/ui/image.js';
import { montrerRetour } from '/ui/retour.js';

export const app = { route: null, meta: null, live: null, moi: null, ws: null, ecoute: {}, decalage: 0, nonLus: 0 };
globalThis.app = app;
app.on = (n, f) => (app.ecoute[n] ??= []).push(f);
app.dire = (n, x) => (app.ecoute[n] || []).forEach((f) => f(x));
app.envoyer = (o) => { if (app.ws?.readyState === 1) { app.ws.send(JSON.stringify(o)); if (o.t === 'ordre') app.son?.signal('radio', 0.3); } else toast('Connexion perdue, nouvelle tentative…', 'erreur'); };
app.heureCourse = () => app.meta.heureDepart + (app.T || 0) / 3600;
/** Heure de départ utilisée pour les estimations : la vraie, ou celle qui est programmée. */
app.heureDepart = () => { if (app.meta.phase !== 'inscription') return app.meta.heureDepart; const d = new Date(app.meta.departPrevu); return d.getHours() + d.getMinutes() / 60; };

installerSon(app); preparerImage(app);
app.reglerAlertes = () => dialogueAlertes(app);
/** Dit au serveur si le jeu est sous les yeux du joueur : c'est ce qui décide des alertes et du résumé au retour. */
const visible = () => { if (app.ws?.readyState === 1) app.ws.send(JSON.stringify({ t: 'visible', oui: !document.hidden })); };
document.addEventListener('visibilitychange', visible);

const $ = (id) => document.getElementById(id);
const VUES = { direct: ['Direct', vueDirect], preparer: ['Préparer', vuePreparer], parcours: ['Parcours', vueParcours], course: ['Course', vueCourse], wiki: ['Wiki', vueWiki] };
const vues = {};
app.aller = (n) => {
  app.vue = n;
  for (const k of Object.keys(VUES)) { $('vue-' + k).hidden = k !== n; }
  dessinerOnglets(); vues[n]?.montrer?.(); for (const k in vues) if (k !== n) vues[k]?.cacher?.();
};
function dessinerOnglets() {
  const course = app.meta.phase !== 'inscription', ordre = ['parcours', 'preparer', 'direct', 'course', 'wiki'];
  $('onglets').replaceChildren(...ordre.map((k) => h('button', { 'aria-current': app.vue === k, onclick: () => app.aller(k) }, k === 'preparer' && course ? (app.moi?.etat === 'fini' ? 'Bilan' : 'Stratégie') : k === 'course' ? { inscription: 'Salon', course: 'Course', fin: 'Résultats' }[app.meta.phase] : VUES[k][0], k === 'direct' && enAttente(app) && h('i.pastille', { role: 'img', 'aria-label': 'décision à prendre' }))));
}

// ---- Connexion ----
let graine = null, essai = 0;
function connecter() {
  const ws = (app.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)); ws.binaryType = 'arraybuffer';
  ws.onopen = () => { essai = 0; visible(); const j = localStorage.getItem('jeton'); if (j) app.envoyer({ t: 'login', jeton: j }); else portail(); };
  ws.onclose = () => { $('statut').textContent = 'Connexion perdue, nouvelle tentative…'; setTimeout(connecter, Math.min(8000, 600 * 2 ** essai++)); };
  ws.onmessage = ({ data }) => {
    if (typeof data !== 'string') { app.dire('instantane', data); return; }
    const m = JSON.parse(data);
    if (m.t === 'course') recevoirCourse(m);
    else if (m.t === 'live') { app.live = m; app.T = m.T; app.meta.vitesse = m.v; app.dire('live', m); statut(); }
    else if (m.t === 'moi') { const avant = app.moi, cle = (x) => x?.dilemmes?.filter((d) => !d.choix).map((d) => d.genre).join() ?? ''; app.moi = m; if (cle(avant) !== cle(m) || avant?.etat !== m.etat) { dessinerOnglets(); if (enAttente(app) && cle(m).length > cle(avant).length) { toast('Ton équipage a besoin d’une décision.'); app.son?.signal('decision', 5); } } app.dire('moi', m); }
    else if (m.t === 'evt') { app.meta?.fil.push(m.e); if (app.meta?.fil.length > 600) app.meta.fil.shift(); recu(m.e); app.dire('evt', m.e); app.son?.evenement(m.e, app.meta.monId, app.meta.vitesse > 3); }
    else if (m.t === 'jeton') { localStorage.setItem('jeton', m.jeton); localStorage.setItem('pseudo', m.pseudo); reprendreAlertes(app); }
    else if (m.t === 'bilan') { app.bilan = m; app.dire('bilan', m); }
    else if (m.t === 'presents') { app.presents = m.L; app.dire('presents', m.L); }
    else if (m.t === 'suivi') { app.suivi = m; app.dire('suivi', m); }
    else if (m.t === 'retour') montrerRetour(app, m);
    else if (m.t === 'refus') { if (m.txt) app.dire('refus', m.txt); else { localStorage.removeItem('jeton'); portail('Le serveur a redémarré et les comptes ont été effacés. Recrée le tien pour continuer.'); } }
    else if (m.t === 'info') toast(m.txt, m.niveau);
  };
}
/** Message d'un autre joueur : annoncé partout, compté comme non lu tant que le fil n'est pas ouvert. */
function recu(e) {
  if (e.type !== 'chat' || e.qui === app.meta?.moi) return; const vus = [...document.querySelectorAll('.messages')].some((x) => x.offsetParent), bref = app.vue === 'direct';
  if (!vus) { app.nonLus++; if (!bref) toast(`${e.qui} : ${e.txt}`); }
}
function recevoirCourse(m) {
  const phase = app.meta?.phase; app.decalage = m.maintenant - Date.now(); app.meta = m; app.presents = m.presents;
  const nouvelle = graine !== m.seed;
  if (nouvelle) {
    graine = m.seed; app.route = racingLine(buildRoute(m.seed, m.longueurKm)); app.memeRoute = empreinte(app.route) === m.empreinte;
    if (!app.memeRoute) toast('Ce navigateur n’a pas calculé la même route que le serveur. Recharge la page avec Ctrl+F5 ; si le message revient, préviens l’organisateur.', 'erreur'); app.live = null; app.moi = null; app.bilan = null; app.suivi = null; app.T = 0;
    for (const k in VUES) if (!vues[k]) vues[k] = VUES[k][1]($('vue-' + k), app) || {};
    app.dire('nouvelle', m);
  }
  app.dire('course', m);
  if (nouvelle || phase !== m.phase) app.vue = null;
  statut(); if (!m.moi) return; // rien ne s'affiche avant la connexion
  $('portail').hidden = true; $('chargement')?.remove(); for (const e of document.querySelectorAll('header,main')) e.inert = false;
  if (!app.vue) app.aller({ inscription: 'parcours', course: 'direct', fin: 'course' }[m.phase]); else dessinerOnglets();
  $('compte').textContent = m.moi;
}
function statut() {
  const m = app.meta; if (!m) return; const el = $('statut');
  if (m.phase === 'inscription') { const r = (m.departPrevu - Date.now() - app.decalage) / 1000; el.replaceChildren('Départ dans ', h('b', {}, duree(r)), ` · ${m.inscrits.length} inscrit${m.inscrits.length > 1 ? 's' : ''}`); }
  else if (m.phase === 'course') el.replaceChildren('Course : ', h('b', {}, duree(app.T || 0)), ` · ${heure(app.heureCourse())}${m.vitesse > 1 ? ` · accéléré ×${m.vitesse}` : ''}`);
  else el.textContent = 'Course terminée';
}
setInterval(statut, 5000);

// ---- Compte et organisation ----
function portail(message = '') {
  const el = $('portail'), connu = localStorage.getItem('pseudo') ?? ''; if (!el.hidden) return;
  for (const k in vues) vues[k]?.cacher?.(); app.vue = null; $('dialogue').close();
  for (const e of document.querySelectorAll('header,main')) e.inert = true;
  let creer = !connu || !!message;
  const erreur = h('p.erreur', { role: 'alert' }), titre = h('h1'), aide = h('p.muet'), ok = h('button.fort', { type: 'submit' });
  const modes = [[false, 'Se connecter'], [true, 'Créer un compte']].map(([c, t]) => h('button', { type: 'button', onclick: () => regler(c) }, t));
  const pseudo = h('input', { name: 'pseudo', required: true, minlength: '2', maxlength: '18', autocomplete: 'username', value: connu }), code = h('input', { name: 'code', type: 'password', required: true, minlength: '4', maxlength: '64' });
  function regler(c) {
    creer = c; erreur.textContent = ''; modes[0].setAttribute('aria-pressed', !c); modes[1].setAttribute('aria-pressed', c);
    titre.textContent = c ? 'Rejoins le raid' : 'Content de te revoir'; ok.textContent = c ? 'Créer mon compte' : 'Se connecter';
    aide.textContent = c ? 'Choisis un pseudo et un code secret. Retiens le code\u00a0: il te servira à revenir depuis un autre appareil.' : 'Entre ton pseudo et ton code secret.'; code.autocomplete = c ? 'new-password' : 'current-password';
  }
  el.replaceChildren(h('div.marque', {}, 'RALLY', h('b', {}, 'AVENTURE')), h('form.panneau', { onsubmit: (e) => { e.preventDefault(); erreur.textContent = ''; app.envoyer({ t: 'login', creer, pseudo: pseudo.value, code: code.value }); } },
    h('div.segment', { role: 'group', 'aria-label': 'Connexion ou création de compte' }, ...modes), titre, aide, message && h('p.avis', {}, message),
    h('label', {}, 'Pseudo', pseudo), h('label', {}, 'Code secret (4 caractères minimum)', code), erreur, ok));
  app.ecoute.refus = [(txt) => { erreur.textContent = txt; }];
  regler(creer); el.hidden = false; $('chargement')?.remove(); (connu ? code : pseudo).focus();
}
$('compte').onclick = () => {
  const d = $('dialogue'), m = app.meta; if (!m?.moi) return;
  const local = (t) => new Date(t - new Date().getTimezoneOffset() * 60e3).toISOString().slice(0, 16);
  const adm = (o) => app.envoyer({ t: 'admin', ...o }), code = h('input', { type: 'password', placeholder: 'Code organisateur', 'aria-label': 'Code organisateur' }), date = h('input', { type: 'datetime-local', value: local(m.departPrevu || Date.now()), 'aria-label': 'Date de départ' });
  d.replaceChildren(h('h2', {}, m.moi), h('p', {}, h('button', { onclick: () => { localStorage.removeItem('jeton'); location.reload(); } }, 'Se déconnecter'), ' ', h('button', { onclick: app.reglerAlertes }, 'Alertes'), ' ', h('button', { onclick: app.dialogueSon }, 'Son'), ' ', h('button', { onclick: app.dialogueImage }, 'Image')), h('h3', { style: 'margin-top:20px' }, 'Organisation'),
    ...(m.admin ? [
      ...(m.phase === 'inscription' ? [h('div', {}, h('p', {}, 'Heure du départ'), h('div.rang', {}, date, h('button', { onclick: () => { adm({ cmd: 'programmer', date: +new Date(date.value) }); d.close(); } }, 'Programmer')), h('p', {}, h('button.fort', { onclick: () => { adm({ cmd: 'lancer' }); d.close(); } }, 'Donner le départ maintenant')))] : []),
      h('p', {}, 'Vitesse du temps (essais)'), h('div.rang', {}, ...COURSE.vitesses.map((v) => h('button', { 'aria-pressed': m.vitesse === v, onclick: () => { adm({ cmd: 'vitesse', v }); d.close(); } }, '×' + v))),
      h('p', { style: 'margin-top:18px' }, h('button', { onclick: () => { if (confirm('Abandonner la course en cours et créer un nouveau parcours ?')) { adm({ cmd: 'nouvelle' }); d.close(); } } }, 'Nouveau parcours'))]
      : [h('p.muet', {}, 'Le code s’affiche dans la fenêtre du serveur.'), h('div.rang', {}, code, h('button', { onclick: () => { adm({ cmd: 'code', code: code.value }); d.close(); } }, 'Valider'))]),
    h('p', { style: 'margin-top:20px' }, h('button.discret', { onclick: () => d.close() }, 'Fermer')));
  d.showModal();
};
connecter();
