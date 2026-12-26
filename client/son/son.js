// Mixage du jeu : voitures, décor et signaux. Il écoute la scène 3D (`scene`, à chaque image) et l'interface (`signal`).
// Il ne fait entendre que ce que tout le monde peut voir : jamais une information cachée.
import { TAUX, VREF, MOTEURS, COUCHES, moteur, boucle, bref, echo } from './synthese.js';
import { VEHICULES } from '../../shared/catalog.js';
import { BIOMES, SURFACES } from '../../shared/route.js';
import { clamp, lerp } from '../../shared/rng.js';

/** Réglages du joueur, gardés sur l'appareil. */
export const REGLAGES = { actif: false, volume: 0.8, voitures: 0.8, ambiance: 0.8, signaux: 0.8, copilote: false };
export const lireReglages = () => { let x = {}; try { x = JSON.parse(localStorage.getItem('son')) ?? {}; } catch { /* réglage illisible : valeurs d'origine */ } return Object.fromEntries(Object.entries(REGLAGES).map(([k, d]) => [k, typeof d === 'boolean' ? (typeof x[k] === 'boolean' ? x[k] : d) : clamp(Number.isFinite(x[k]) ? x[k] : d, 0, 1)])); };

const TAMPONS = new Map(), REGIMES = {}; // échantillons déjà calculés, gardés même si le son est coupé puis remis
const VITESSE_SON = 340, PORTEE = 420; // m/s ; m au-delà desquels une voiture ne s'entend plus
// Micro de chaque caméra. pres : m en deçà desquels le son est à plein niveau ; air : vent de la vitesse ; bord : à bord de la voiture
const MICROS = { bord: { pres: 18, air: 0 }, heli: { pres: 34, air: 0.15, heli: 0.55 }, drone: { pres: 15, air: 0.03 }, suivi: { pres: 9, air: 0.2 }, capot: { pres: 4, air: 0.45, bord: 1 }, libre: { pres: 9, air: 0.05 } };
// Vie de chaque région : oiseaux le jour, cigales quand il fait chaud, grillons la nuit, et part d'écho
const VIE = { dunes: [0, 0, 0.12, 0.02], piste: [0.12, 0.15, 0.4, 0.03], rocaille: [0.1, 0.2, 0.35, 0.3], montagne: [0.4, 0, 0.2, 0.4], oued: [0.4, 0.3, 0.6, 0.6], chott: [0, 0, 0, 0.02], savane: [0.6, 0.6, 1, 0.04], foret: [1, 0.1, 0.5, 0.25], plaine: [0.8, 0.3, 0.7, 0.04] };
const CRIS = { chevres: 'chevre', moutons: 'mouton', vaches: 'vache', ferme: 'vache', elephants: 'elephant', dromadaires: 'dromadaire', caravane: 'dromadaire', nomades: 'dromadaire', puits: 'dromadaire', village: 'chien', cases: 'chien', chalet: 'chien' };
const PUBLIC = { arche: 1, bivouac: 0.7, public: 0.8, commissaires: 0.25, media: 0.2, village: 0.25 }; // importance de la foule
// Nombre de versions des sons qui reviennent souvent, pour éviter l'effet de répétition
const VARIANTES = { choc: 3, tole: 4, caillou: 5, battement: 2, petarade: 3, decharge: 2, eclaboussure: 3, oiseau: 6, tonnerre: 3, acclamation: 2, visseuse: 2, chevre: 2, mouton: 2, vache: 2, dromadaire: 2, elephant: 2, chien: 2 };
const SIGNAUX_COURSE = { course: 'depart', chat: 'message' };

/** Panoramique, éloignement et direction d'une source, vus de la caméra. o : position relative à la caméra. */
export function placer(o, droite, pres) {
  const d = Math.hypot(o.x, o.y, o.z), plein = Math.min(1, d / 6);
  return { d, pan: clamp((o.x * droite.x + o.y * droite.y + o.z * droite.z) / Math.max(d, 1) * 0.8 * plein, -1, 1), g: d <= pres ? 1 : (pres / d) ** 1.25 * clamp((PORTEE - d) / 120, 0, 1), clair: 17000 * Math.exp(-Math.max(0, d - pres) / 190) + 350 };
}

export class Son {
  /** contexte : fourni par les essais hors ligne ; sinon celui du navigateur. */
  constructor(reglages = lireReglages(), { contexte, mobile = false } = {}) {
    const A = (this.a = contexte ?? new AudioContext({ latencyHint: 'interactive' })); this.r = reglages; this.mobile = mobile; this.pret = !!contexte; this.parle = false; this.voix = new Map(); this.dernier = {}; this.lisse = 0; this.bruits = 0;
    const gain = (v, vers) => { const g = A.createGain(); g.gain.value = v; if (vers) g.connect(vers); return g; };
    // Sortie : un limiteur évite toute saturation quand plusieurs voitures passent
    const fin = A.createDynamicsCompressor(); fin.threshold.value = -10; fin.knee.value = 8; fin.ratio.value = 12; fin.attack.value = 0.004; fin.release.value = 0.18; fin.connect(gain(0.8, A.destination));
    this.sortie = gain(0, fin); this.monde = gain(0, this.sortie); this.bus = { voitures: gain(1, this.monde), ambiance: gain(1, this.monde), signaux: gain(1, this.sortie) };
    // Écho du lieu, commun à toutes les sources du monde
    const s = mobile ? 0.9 : 1.7, ir = A.createBuffer(2, Math.round(s * A.sampleRate), A.sampleRate); for (const c of [0, 1]) ir.copyToChannel(echo(s, c, A.sampleRate), c); const co = A.createConvolver(); co.buffer = ir; this.reverb = gain(0, co); co.connect(this.monde); this.bus.voitures.connect(this.reverb);
    this.regler();
  }
  /** Applique les réglages du joueur, et les garde. */
  regler(x = {}) { Object.assign(this.r, x); const t = this.a.currentTime, r = this.r; this.vers(this.sortie.gain, r.actif ? r.volume ** 1.6 : 0, 0.05); for (const k in this.bus) this.vers(this.bus[k].gain, (r[k] / 0.8) ** 1.6, 0.05); if (!t && r.actif) this.sortie.gain.value = r.volume ** 1.6; }
  vers(p, v, tc = 0.05) { p.setTargetAtTime(v, this.a.currentTime, tc); }
  /** Échantillons d'un son, calculés à la première écoute puis gardés. */
  tampon(cle, faire) { let b = TAMPONS.get(cle); if (!b) { const x = faire(); b = new AudioBuffer({ length: x.length, sampleRate: TAUX }); b.copyToChannel(x, 0); TAMPONS.set(cle, b); } return b; }
  couche(id, k, ch) { const cle = `${id}${k}${ch}`, b = this.tampon(cle, () => { const m = moteur(id, k, !!ch); REGIMES[cle] = m.rpm; return m.x; }); return [b, REGIMES[cle]]; }
  /** Fait calculer tous les sons à l'écart. Le monde se met à sonner quand l'essentiel est là ; un signal demandé avant est calculé sur place. */
  preparer() {
    if (TAMPONS.has('pret')) { this.pret = true; return; } const w = new Worker('/son/atelier.js', { type: 'module' }), pret = () => { TAMPONS.set('pret', true); this.pret = true; }; w.onerror = () => { w.terminate(); pret(); };
    w.onmessage = ({ data: m }) => { if (m.pret) pret(); else if (m.fini) w.terminate(); else { if (m.rpm) REGIMES[m.cle] = m.rpm; this.tampon(m.cle, () => m.x); } }; w.postMessage({ variantes: VARIANTES });
  }
  source(b, { boucle: l = true, taux = 1, quand = 0 } = {}) { const s = this.a.createBufferSource(); s.buffer = b; s.loop = l; s.playbackRate.value = taux; s.start(quand || undefined); return s; }
  /** Boucle prête à l'emploi, muette : on la règle ensuite avec son gain. */
  nappe(nom, sortie, filtre) { const s = this.source(this.tampon(nom, () => boucle(nom))), g = this.a.createGain(); g.gain.value = 0; let f = null; if (filtre) { f = this.a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filtre; s.connect(f); f.connect(g); } else s.connect(g); g.connect(sortie); return { s, g: g.gain, f: f?.frequency, fin: () => { s.stop(); g.disconnect(); } }; }
  /** Son bref. pan et clair placent la source. */
  jouer(nom, { g = 1, pan = 0, clair = 0, taux = 1, vers = this.bus.voitures, apres = 0 } = {}) {
    if (g < 0.004 || this.bruits > (this.mobile ? 14 : 32)) return; const A = this.a, v = Math.floor(Math.random() * (VARIANTES[nom] ?? 1)), s = this.source(this.tampon(`${nom}${v}`, () => bref(nom, v)), { boucle: false, taux, quand: A.currentTime + apres }), n = A.createGain(); n.gain.value = g; let bout = s;
    if (clair && clair < 12000) { const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = clair; bout.connect(f); bout = f; } bout.connect(n); bout = n;
    if (pan) { const p = A.createStereoPanner(); p.pan.value = pan; bout.connect(p); bout = p; } bout.connect(vers); this.bruits++; s.onended = () => { this.bruits--; bout.disconnect(); };
  }
  /** Signal de l'interface. Le même ne se répète pas avant quelques secondes. */
  signal(nom, repos = 1.5) { const t = this.a.currentTime; if (!this.r.actif || !this.r.signaux || t < (this.dernier[nom] ?? -1e9) + repos) return; this.dernier[nom] = t; this.jouer(nom, { g: 0.32, vers: this.bus.signaux }); }
  /** Événement de la course. Seuls ceux qui touchent l'équipe du joueur, et les grands moments, ont un signal. */
  evenement(e, moi, vite) {
    const nom = SIGNAUX_COURSE[e.type]; if (nom) return this.signal(nom); if (moi === null || vite) return;
    if (e.type === 'double') { if (e.id === moi) this.signal('gagne', 6); else if (e.autre === moi) this.signal('perd', 6); }
    else if (e.id === moi && e.type === 'incident') this.signal('alerte', 4); else if (e.id === moi && e.type === 'arrivee') this.signal('arrivee');
  }

  // ---- Monde ----
  /** Coupe le son du monde quand la course n'est plus à l'écran, et libère les sources. */
  taire() { this.vers(this.monde.gain, 0, 0.06); this.enScene = false; clearTimeout(this.tFin); this.tFin = setTimeout(() => { if (this.enScene) return; this.vider(); }, 600); }
  vider() { for (const v of this.voix.values()) v.fin(); this.voix.clear(); if (this.decor) { for (const n of Object.values(this.decor)) n.fin(); this.decor = null; } }
  fermer() { clearTimeout(this.tFin); this.vider(); return this.a.close(); }
  /**
   * Une image de la course. S : { voitures: [{ id, modele, vmax, q, o }], sujet, droite, camera, coupe, dt, vite, met, biome, rugo, lieux, helico, gue(q) }
   * o : position relative à la caméra ; droite : axe horizontal de l'image.
   */
  scene(S) {
    if (!this.r.actif || !this.pret || this.a.state === 'closed') return; this.enScene = true; this.lisse += S.dt; if (this.lisse < 0.024 && !S.coupe) return; const dt = Math.min(0.12, this.lisse), micro = MICROS[S.camera] ?? MICROS.suivi; this.lisse = 0; this.vers(this.monde.gain, this.parle ? 0.5 : 1, 0.12);
    // Les voitures les plus proches ont une voix ; celle qu'on suit passe toujours en premier
    const L = S.voitures.map((c) => ({ c, p: placer(c.o, S.droite, micro.pres) })).filter((x) => x.p.g > 0.006 && (x.c.q.etat === 1 || x.c.allume || this.voix.has(x.c.id))).sort((a, b) => (b.c.id === S.sujet) - (a.c.id === S.sujet) || a.p.d - b.p.d).slice(0, this.mobile ? 3 : 5), vus = new Set(L.map((x) => x.c.id));
    for (const [id, v] of this.voix) if (!vus.has(id)) { v.fin(); this.voix.delete(id); }
    for (const { c, p } of L) { let v = this.voix.get(c.id); if (!v) this.voix.set(c.id, (v = new Voix(this, c))); v.maj(dt, c, p, S, micro, c.id === S.sujet); }
    this.ambiance(dt, S, micro);
  }
  ambiance(dt, S, micro) {
    const D = (this.decor ??= Object.fromEntries([['vent', 700], ['sifflement', 7000], ['pluie', 9000], ['toit', 5000], ['grillons'], ['cigales'], ['foule', 6000], ['groupe', 900], ['helico', 5000], ['souffle', 900]].map(([k, f]) => [k, this.nappe(k === 'souffle' ? 'vent' : k, this.bus.ambiance, f)]))), m = S.met, B = BIOMES[S.biome].id, [ois, cig, gri, ech] = VIE[B], t = (this.t = (this.t ?? 0) + dt), v = S.suivi?.v ?? 0, nuit = m.nuit, sec = 1 - m.pluie;
    const raf = 0.72 + 0.28 * Math.sin(t * 0.43) * Math.sin(t * 0.19 + 1.3), am = this.bus.ambiance, hasard = (parMin) => Math.random() < (parMin / 60) * dt;
    this.vers(this.reverb.gain, ech * (micro.bord ? 0.35 : 1), 0.8);
    this.vers(D.vent.g, (0.05 + 0.42 * m.vent) * raf, 0.4); this.vers(D.vent.f, 260 + 1100 * m.vent * raf, 0.4); this.vers(D.sifflement.g, 0.5 * m.sable * raf, 0.5);
    this.vers(D.pluie.g, 0.5 * Math.min(1, m.pluie * 1.3) * (micro.bord ? 0.6 : 1), 0.6); this.vers(D.toit.g, micro.bord ? 0.55 * m.pluie : 0, 0.3);
    this.vers(D.souffle.g, micro.air * Math.min(1.3, (Math.abs(v) / 34) ** 2), 0.15); this.vers(D.souffle.f, 350 + 34 * Math.abs(v), 0.15); // l'air déplacé, à la vitesse de la caméra
    this.vers(D.grillons.g, 0.075 * gri * nuit * sec, 1); this.vers(D.cigales.g, 0.06 * cig * (1 - nuit) * sec * clamp((m.temp - 22) / 8, 0, 1), 1);
    if (hasard(26 * ois * (1 - nuit) * sec)) this.jouer('oiseau', { g: 0.05 + 0.1 * Math.random(), pan: Math.random() * 1.6 - 0.8, vers: am, clair: 9000 }); if (hasard(0.7 * (1 - nuit) * (B === 'montagne' || B === 'rocaille' || B === 'oued' ? 1 : 0))) this.jouer('rapace', { g: 0.07, pan: Math.random() - 0.5, vers: am });
    if (m.pluie > 0.72 && hasard(3.2)) this.jouer('tonnerre', { g: 0.35 + 0.45 * Math.random(), pan: Math.random() - 0.5, taux: 0.85 + 0.3 * Math.random(), vers: am, clair: 300 + 900 * Math.random() });
    // Lieux de vie : la foule la plus proche, et les cris des bêtes
    let foule = null, biv = null; for (const l of S.lieux) { const p = placer(l.o, S.droite, 16), n = (PUBLIC[l.type] ?? 0) * (l.type === 'bivouac' ? 1 : 1 - 0.45 * nuit); if (n * p.g > (foule?.g ?? 0.01)) foule = { g: n * p.g, p, l }; if (l.type === 'bivouac' && p.g > 0.02) biv = p; const cri = CRIS[l.type]; if (cri && p.d < 140 && hasard(cri === 'elephant' ? 5 : 9)) this.jouer(cri, { g: 0.5 * p.g, pan: p.pan, clair: p.clair, taux: 0.88 + 0.26 * Math.random(), vers: am }); }
    this.vers(D.foule.g, foule ? 0.34 * foule.g : 0, 0.3); if (foule) this.vers(D.foule.f, foule.p.clair, 0.3);
    if (foule && v > 9 && foule.l.d < 55 && this.salue !== foule.l.cle) { this.salue = foule.l.cle; const o = { pan: foule.p.pan, clair: foule.p.clair, vers: am }; this.jouer('acclamation', { ...o, g: 0.75 * foule.g, taux: 0.95 + 0.1 * Math.random() }); if (PUBLIC[foule.l.type] > 0.6 && Math.random() < 0.6) this.jouer('corne', { ...o, g: 0.2 * foule.g, taux: 0.9 + 0.25 * Math.random(), apres: 0.3 + Math.random() }); }
    this.vers(D.groupe.g, biv ? 0.16 * biv.g : 0, 0.4); if (biv && hasard(14)) this.jouer('visseuse', { g: 0.2 * biv.g, pan: biv.pan, clair: biv.clair, taux: 0.9 + 0.2 * Math.random(), vers: am });
    const h = S.helico && placer(S.helico, S.droite, 26); this.vers(D.helico.g, micro.heli ? 0.3 * micro.heli : h ? 0.2 * h.g : 0, 0.4); this.vers(D.helico.f, micro.heli ? 1500 : h ? h.clair * 0.5 : 800, 0.4);
  }
}

/** Tout ce qu'on entend d'une voiture. */
class Voix {
  constructor(S, c) {
    const A = (this.a = S.a); this.S = S; const id = VEHICULES.find((v) => v.nom === c.modele)?.id ?? 'atlas', M = (this.m = MOTEURS[id]); this.rap = 0; this.sources = []; this.accord = 1 + 0.022 * Math.sin(c.id * 2.4); // deux moteurs ne tournent jamais à l'unisson
    const g = (v, vers) => { const x = A.createGain(); x.gain.value = v; x.connect(vers); return x; };
    this.pan = A.createStereoPanner(); this.pan.connect(S.bus.voitures); this.clair = A.createBiquadFilter(); this.clair.type = 'lowpass'; this.clair.Q.value = 0.3; this.clair.frequency.value = 300; this.clair.connect(this.pan); this.tout = g(0, this.clair);
    // Moteur : une couche par régime, chacune en charge et pied levé, qui restent en phase
    this.rate = g(1, this.tout); this.moteur = g(0, this.rate); this.couches = [];
    for (let k = 0; k < COUCHES; k++) for (const ch of [1, 0]) { const [b, rpm] = S.couche(id, k, ch), s = S.source(b, { taux: M.ralenti / rpm, quand: A.currentTime + 0.01 }), gg = g(0, this.moteur); s.connect(gg); this.sources.push(s); this.couches.push({ s, g: gg.gain, rpm, k, ch }); }
    this.sol = null; this.eau = S.nappe('eau', this.tout, 4500); this.derape = S.nappe('derapage', this.tout); this.crisse = S.nappe('crissement', this.tout); this.nappes = [this.eau, this.derape, this.crisse]; this.g = 0; this.avant = null; this.dop = 1; this.pre = 0; this.tour = 0; this.choc = 0; this.air = false; this.etat = c.q.etat; this.levee = 0;
  }
  /** Voix de premier plan : engrenages et turbo, seulement pour la voiture suivie. */
  detail(oui) { if (oui && !this.engr) { this.engr = this.S.nappe('boite', this.tout, 3200); this.turb = this.S.nappe('turbine', this.tout); this.nappes.push(this.engr, this.turb); } if (!oui && this.engr) for (const n of [this.engr, this.turb]) this.S.vers(n.g, 0, 0.1); }
  maj(dt, c, p, S, micro, sujet) {
    const { q } = c, X = this.S, V = (par, v, tc) => X.vers(par, v, tc), v = Math.abs(q.v), roule = q.etat === 1, tourne = roule || c.allume, lent = !S.vite;
    // Effet Doppler : variation de la distance à la caméra, lissée ; remise à zéro quand la caméra change
    const vr = S.coupe || this.avant === null || !lent ? 0 : clamp((p.d - this.avant) / dt, -75, 75); this.avant = p.d; this.dop += (VITESSE_SON / (VITESSE_SON + vr) - this.dop) * (S.coupe ? 1 : 1 - Math.exp(-dt / 0.09)); const dop = this.dop, tcp = S.coupe ? 0.01 : 0.06;
    V(this.tout.gain, p.g * (sujet ? 1 : 0.8), tcp); V(this.pan.pan, p.pan, tcp);
    // L'échappement est à l'arrière : la voiture sonne plus claire quand elle s'éloigne que quand elle arrive
    const cap = -(Math.cos(q.psi) * c.o.x + Math.sin(q.psi) * c.o.z) / Math.max(p.d, 1); V(this.clair.frequency, clamp(p.clair * (micro.bord ? 0.75 : 0.8 - 0.3 * cap), 250, 18000), tcp);
    const place = (g, extra = {}) => ({ g: g * p.g, pan: p.pan, clair: p.clair, ...extra }), M = this.m, rpm = clamp(q.reg * M.max, M.ralenti, M.max), u = rpm / M.max, passe = roule && q.rap && this.rap && q.rap !== this.rap; this.rap = q.rap; if (passe) this.coupe = M.coupure; this.coupe = Math.max(0, (this.coupe ?? 0) - dt); // rapport et régime viennent de la physique
    if (this.etat !== q.etat) { if (q.etat === 1 && this.etat === 2 && lent) X.jouer('demarreur', place(0.4)); this.etat = q.etat; }
    // Couches du moteur : fondu entre les deux régimes voisins, et entre pied levé et pleine charge
    const x = (Math.log(rpm / M.ralenti) / Math.log(M.max / M.ralenti)) * (COUCHES - 1), ch = roule ? clamp((this.coupe ? 0.1 : q.gaz) * 1.15, 0, 1) : 0; this.ch = (this.ch ?? 0) + (ch - (this.ch ?? 0)) * (1 - Math.exp(-dt / 0.045));
    for (const k of this.couches) { V(k.s.playbackRate, (rpm / k.rpm) * dop * this.accord, 0.03); V(k.g, Math.max(0, 1 - Math.abs(x - k.k)) * (k.ch ? this.ch : 1 - this.ch), 0.03); }
    V(this.moteur.gain, tourne ? (0.34 + 0.36 * u) * (0.55 + 0.45 * this.ch) * (micro.bord ? 1.1 : 1) : 0, tourne ? 0.05 : 0.25);
    // Moteur abîmé (fumée visible) : il a des ratés
    const fum = (q.fl >> 3) & 3; if (fum > 1 && tourne && Math.random() < dt * (fum - 1) * 4) { const t = this.a.currentTime, d = 0.04 + 0.07 * Math.random(); this.rate.gain.setTargetAtTime(0.25, t, 0.004); this.rate.gain.setTargetAtTime(1, t + d, 0.006); if (Math.random() < 0.3) X.jouer('petarade', place(0.3, { taux: 0.8 })); }
    if (passe && p.d < 60) X.jouer('crabot', place(sujet ? 0.16 : 0.08, { taux: 0.9 + 0.2 * Math.random() }));
    // Pied levé à haut régime : pétarades, et décharge du turbo
    if (roule) { this.pre += ((M.turbo * u * q.gaz) - this.pre) * (1 - Math.exp(-dt / (q.gaz * u > this.pre ? 0.45 : 0.12))); this.levee = q.gaz < 0.12 ? this.levee + dt : 0; if (this.levee > 0 && this.levee <= dt * 1.5) { if (this.haut > 0.35) X.jouer('decharge', place(0.22 * this.haut, {})); if (u > 0.62) for (let i = 0, nb = Math.floor(Math.random() * 4); i < nb; i++) X.jouer('petarade', place(0.16 + 0.2 * Math.random(), { taux: 0.9 + 0.3 * Math.random(), apres: 0.06 + 0.11 * i })); } this.haut = q.gaz > 0.3 ? this.pre : (this.haut ?? 0) * 0.8; }
    this.detail(sujet && p.d < 40); if (this.engr && sujet) { V(this.engr.s.playbackRate, Math.max(0.05, (v / 18) * dop), 0.05); V(this.engr.g, roule ? (micro.bord ? 0.05 : 0.018) * Math.min(1, v / 14) * (0.5 + 0.5 * this.ch) : 0, 0.08); V(this.turb.s.playbackRate, (0.7 + 1.5 * this.pre) * dop, 0.08); V(this.turb.g, roule ? 0.035 * this.pre ** 1.5 : 0, 0.08); }
    // Pneus sur le sol, avec un fondu quand il change
    const nom = SURFACES[c.surf].id; if (this.sol?.nom !== nom) { if (this.sol) { const a = this.sol; V(a.g, 0, 0.12); setTimeout(() => a.fin(), 700); } this.sol = Object.assign(X.nappe(nom, this.tout), { nom }); }
    const w = Math.min(1.5, v / 28), hum = S.met.humide, mou = c.surf !== 5 && c.surf !== 4, air = q.fl & 4 ? 0.12 : 1, rug = c.rugo; V(this.sol.s.playbackRate, clamp(0.45 + 0.55 * (v / VREF), 0.4, 1.7) * dop, 0.06); V(this.sol.g, roule ? 0.52 * w ** 1.15 * (0.8 + 0.5 * rug) * (1 - 0.35 * hum) * air : 0, 0.06);
    const gue = roule && c.gue; V(this.eau.g, roule ? air * w * (gue ? 1.3 : 0.45 * hum) : 0, 0.08); if (gue && !this.gue && v > 2) X.jouer('eclaboussure', place(0.4 + 0.5 * w, { taux: 1.1 - 0.35 * S.met.crue })); this.gue = gue;
    // Glisse : crissement sur sol dur et sec, gerbe de terre sinon
    const gl = roule && v > 4 ? clamp((q.glisse - 0.1) * 2.6, 0, 1) * Math.min(1, v / 12) * air : 0, bloc = roule && q.frein > 0.75 && v > 6 ? 0.35 : 0, sec = c.surf === 5 ? 1 - 0.75 * hum : c.surf === 4 ? 0.3 * (1 - hum) : 0;
    V(this.crisse.g, 0.34 * sec * Math.max(gl, bloc * sec), 0.05); V(this.crisse.s.playbackRate, (0.85 + 0.25 * gl) * dop, 0.08); V(this.derape.g, 0.6 * (1 - sec) * Math.max(gl, bloc * 0.6) * (mou ? 1 : 0.6), 0.05);
    if (!lent || !roule || p.d > 90) { this.comp = q.comp; return; }
    // Chocs de suspension : compression rapide ou retour au sol
    const enAir = !!(q.fl & 4), dc = (q.comp - (this.comp ?? q.comp)) / dt; this.comp = q.comp; this.choc -= dt; const fort = this.air && !enAir ? 0.35 + clamp(dc / 4, 0, 0.6) : dc > 0.9 && q.comp > 0.14 ? clamp((dc - 0.7) / 3.5, 0.05, 0.8) : 0; this.air = enAir;
    if (fort && this.choc <= 0) { this.choc = 0.16; X.jouer('choc', place(0.85 * fort, { taux: 0.85 + 0.3 * Math.random() })); if (((q.fl >> 5) & 3) > 1 && Math.random() < 0.7) X.jouer('tole', place(0.3 * fort, { taux: 0.8 + 0.4 * Math.random() })); }
    // Pierres projetées sous la caisse
    if (p.d < 30 && (c.surf === 1 || c.surf === 2 || c.surf === 3) && !gue && Math.random() < dt * w * (c.surf === 3 ? 1.5 : 7) * (1 + 3 * gl)) X.jouer('caillou', place((micro.bord ? 0.3 : 0.12) * Math.random(), { taux: 0.6 + 0.9 * Math.random() }));
    // Pneu crevé : un battement par tour de roue
    if (q.fl & 1) { this.tour += (v * dt) / 2.6; if (this.tour >= 1) { this.tour %= 1; X.jouer('battement', place(0.26 * Math.min(1, 0.3 + v / 14), {})); } }
  }
  fin() { const t = this.a.currentTime; this.tout.gain.cancelScheduledValues(t); this.S.vers(this.tout.gain, 0, 0.04); const f = () => { for (const s of this.sources) s.stop(); for (const n of [...this.nappes, this.sol]) n?.fin(); this.pan.disconnect(); }; if (this.S.a.state === 'closed') return; setTimeout(f, 300); }
}
