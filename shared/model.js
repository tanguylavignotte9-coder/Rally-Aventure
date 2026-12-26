// Modèle commun à la course en direct et au simulateur de stratégie.
// Tout ce qui décrit l'adhérence, l'usure, la fatigue et la durée des arrêts est ici.
import { SURFACES } from './route.js';
import { PNEUS, iPneu } from './catalog.js';
import { clamp } from './rng.js';
import { SERVICE, REPOS, REGLES_DEFAUT, BORNES, INCIDENTS, VARIATION, CEDER, ERREURS, RISQUES, METEO, PARIS, KG_LITRE, AVARIES, AVIS, CONSIGNES, TRACES, TERRAIN, DEPARTS, RIVAL } from './regles.js';

export const G = 9.81;

/**
 * Pneus : force latérale en fonction de l'angle de dérive, forme sin(C·atan(B·alpha)), par surface.
 * Sur sol dur, la courbe monte vite puis retombe : la voiture est précise. Sur sol meuble, le pneu doit creuser pour trouver
 * son appui : la force monte lentement et ne retombe pas. La voiture tourne donc en glisse, et reste contrôlable.
 */
/** Raideur relative de l'essieu avant et arrière. L'avant demande plus d'angle que l'arrière : il faut braquer pour tourner,
 *  la voiture prévient en élargissant, et l'arrière ne passe devant que sous les gaz ou au freinage. */
export const TRAIN = [[0.72, 1.3], [0.72, 1.3], [0.8, 1.2], [0.72, 1.3], [0.78, 1.22], [0.85, 1.15]];
export const DERIVE = [{ B: 5.8, C: 1.12 }, { B: 6.4, C: 1.12 }, { B: 11.5, C: 1.25 }, { B: 6.8, C: 1.14 }, { B: 9, C: 1.2 }, { B: 15, C: 1.38 }]; // sable, gravier, roche, terre, dur, goudron
export const courbePneu = (si, hum, a) => { const P = DERIVE[si]; return Math.sin(P.C * Math.atan(P.B * (si === 3 || si === 4 ? 1 - 0.25 * hum : 1) * a)); };
/** Angle de dérive nécessaire pour utiliser la part q de l'adhérence. */
export const deriveePour = (si, hum, q) => { const P = DERIVE[si]; return Math.tan(Math.asin(Math.min(q, 0.96)) / P.C) / (P.B * (si === 3 || si === 4 ? 1 - 0.25 * hum : 1)); };
export const ALLURES = [
  { nom: 'Prudent', court: 'Prudent', grip: 0.62, gaz: 0.72, casse: 0.8, crete: 0.75, effort: 0.8, desc: 'Préserve tout. Pour une voiture blessée ou un pilote épuisé.' },
  { nom: 'Économe', court: 'Éco', grip: 0.7, gaz: 0.82, casse: 0.9, crete: 0.85, effort: 0.9, desc: 'Moins d’essence et d’usure, peu de temps perdu.' },
  { nom: 'Normal', court: 'Normal', grip: 0.77, gaz: 0.92, casse: 1, crete: 1, effort: 1, desc: 'Bon rythme tenable toute la course.' },
  { nom: 'Attaque', court: 'Attaque', grip: 0.84, gaz: 1, casse: 1.1, crete: 1.2, effort: 1.18, desc: 'Rapide, mais pneus, mécanique et pilote en souffrent.' },
  { nom: 'Maximum', court: 'Max', grip: 0.9, gaz: 1, casse: 1.2, crete: 1.45, effort: 1.4, desc: 'À la limite. Fautes et casse probables si ça dure.' },
];
// Pression des pneus
export const PRESSIONS = [
  { nom: 'Basse', mu: [1.12, 1.01, 0.98, 1.02, 0.97, 0.93], crr: [0.5, 1.1, 1.2, 1.08, 1.25, 1.4], punct: 1.6, usure: 1.12, vmax: 36, desc: 'Flotte sur le sable. Fragile sur les cailloux, et la vitesse de pointe est limitée.' },
  { nom: 'Moyenne', mu: [1, 1, 1, 1, 1, 1], crr: [1, 1, 1, 1, 1, 1], punct: 1, usure: 1, vmax: 99, desc: 'Convient partout.' },
  { nom: 'Haute', mu: [0.88, 1, 1.03, 0.985, 1.03, 1.04], crr: [1.4, 0.86, 0.86, 0.88, 0.76, 0.74], punct: 0.42, usure: 0.8, vmax: 99, desc: 'Roule mieux sur le dur, crève et s’use moins. S’enfonce dans le sable.' },
];
export const ORGANES = [
  { id: 'moteur', nom: 'Moteur', effet: 'perte de puissance' },
  { id: 'transmission', nom: 'Transmission', effet: 'perte de motricité, rapports plus lents à passer' },
  { id: 'suspension', nom: 'Suspension', effet: 'vitesse réduite sur chemin cassant' },
  { id: 'refroid', nom: 'Refroidissement', effet: 'le moteur s’use plus vite' },
  { id: 'chassis', nom: 'Châssis et direction', effet: 'moins précise en virage' },
];

export function etatInitial(f, setup) {
  return {
    fuel: f.res, pneu: iPneu(setup.pneuDepart), pr: 1, usure: 0, creve: 0, secours: f.secours, avarie: null,
    stock: PNEUS.map((p) => setup.stock[p.id] || 0),
    dmg: { moteur: 0, transmission: 0, suspension: 0, refroid: 0, chassis: 0 }, fatigue: 0,
  };
}

/** Sol qui cède sous la roue : sable, gravier, roche, terre, terre dure, goudron. */
const MEUBLE = [1, 0.3, 0, 0.6, 0.1, 0], MOTRICITE = { sec: 0.05, mouille: 0.09 };
/** c : { hum, passees }, humidité du sol et voitures déjà passées. Sans `passees`, la piste est supposée propre. */
export function adherence(f, e, si, pr, c) {
  const { hum, passees } = c;
  const S = SURFACES[si], P = PNEUS[e.pneu];
  let mu = S.mu * P.mu[si] * PRESSIONS[pr].mu[si] * f.grip * f.appui;
  if (hum > 0) { let w = S.wet.mu; if (w < 1) w = Math.min(1, w * P.boue); mu *= 1 + (w - 1) * hum; }
  if (f.mot === 2) mu *= 1 - MOTRICITE.sec * MEUBLE[si] - MOTRICITE.mouille * MEUBLE[si] * hum; // deux roues motrices : l'arrière décroche dès que le sol cède
  if (passees < TERRAIN.passages) mu *= 1 - TERRAIN.balai[si] * (1 - passees / TERRAIN.passages) * (1 - hum); // celui qui ouvre balaie le gravier libre
  mu *= 1 - 0.2 * e.usure * e.usure * e.usure;
  mu *= 1 - 0.09 * e.dmg.chassis - 0.05 * e.dmg.suspension;
  return e.creve ? mu * 0.7 : mu;
}
export function roulement(e, si, pr, hum, ro) {
  const S = SURFACES[si];
  return S.crr * PNEUS[e.pneu].crr[si] * PRESSIONS[pr].crr[si] * (1 + (S.wet.crr - 1) * hum) + 0.012 * ro + (e.creve ? 0.05 : 0);
}
/** Masse de la voiture avec l'essence à bord. */
export const masse = (f, e) => f.masse + KG_LITRE * e.fuel;
/** Part de la puissance que l'air laisse au moteur : il se raréfie en altitude. */
export const souffle = (f, c) => 1 - (TERRAIN.air * f.air * Math.max(0, c?.alt || 0)) / 1000;
/** Vent de face en m/s, négatif s'il pousse. th : cap de la route. */
export const ventFace = (c, th) => (c.vent ? -TERRAIN.vent * c.vent * Math.cos(c.dir - th) : 0);
/** Traînée de l'air, en newtons. */
export const trainee = (f, v, face = 0) => 0.6 * f.cda * (v + face) * Math.abs(v + face);
/** Puissance maximale aux roues, au meilleur régime. La boîte (`boite.js`) dit quelle part en est disponible à chaque vitesse. */
export const puissance = (f, e, c) => f.kw * 1000 * 0.9 * souffle(f, c) * (1 - 0.55 * e.dmg.moteur ** 2) * (1 - 0.35 * e.dmg.transmission ** 2);

/** Vitesse de confort sur chemin cassant (m/s). */
export const vConfort = (f, e, ro) => (57 * f.travel * (1 - 0.5 * e.dmg.suspension ** 1.5)) / (0.55 + 3.1 * ro);

/** Niveau de pilotage effectif, réduit par la fatigue. */
export const talent = (f, e) => 0.985 * (1 - 0.08 * e.fatigue * e.fatigue);

/** Part de chaque condition dans l'incertitude du pilote, de 0 à 1. */
export const conditions = (f, e, c, dens = 0) => ({ base: 1, fatigue: e.fatigue ** 2, nuit: c.nuit * (27 / f.nuit) ** 1.5, pluie: c.hum, voile: (c.voile || 0) * f.brume, poussiere: Math.min(1, dens) * (1 + Math.max(0, f.brume - 1) * c.nuit), pneus: e.usure ** 3, degats: 0.6 * e.dmg.chassis + 0.4 * e.dmg.suspension });
/** Incertitude du pilote sur l'adhérence et les dangers. Tout s'additionne. */
export function incertitude(f, e, c, dens = 0) { const q = conditions(f, e, c, dens); let s = 0; for (const k in q) s += q[k] * ERREURS.parts[k].v; return s; }
/** Erreur d'une lecture, en nombre d'incertitudes : presque toujours petite, rarement grosse (loi de Student à trois degrés). */
export function ecartHumain(rand) {
  const g = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()), q = (g() ** 2 + g() ** 2 + g() ** 2) / 3;
  return clamp(g() / Math.sqrt(Math.max(q, 0.02)), -6, 6);
}
/** Probabilité qu'une erreur dépasse x incertitudes (même loi). */
export const queueErreur = (x) => { const u = x / Math.sqrt(3); return 0.5 - (u / (1 + u * u) + Math.atan(u)) / Math.PI; };
/** s de conduite moyenne qui épuisent un pilote reposé. */
export const VEILLE = 37800;
/** Marge gardée en virage : l'erreur de lecture (en logarithme d'adhérence) qui met la voiture dehors. L'allure la fixe. */
export const marge = (f, e, al) => Math.max(0.02, Math.log(SEUIL / (ALLURES[al].grip * talent(f, e))));
const SEUIL = 1.02;
/** Probabilité de sortir dans un virage pris à la limite que se fixe le pilote. */
export const risqueSortie = (f, e, al, c, dens = 0) => queueErreur(marge(f, e, al) / incertitude(f, e, c, dens));
/** Niveau de risque affiché, de 0 (faible) à 3. */
export const niveauRisque = (p) => RISQUES.findIndex((r) => p <= r.max);
/** Conditions qui pèsent le plus sur les fautes, de la plus forte à la plus faible. */
export const causesRisque = (f, e, c, dens = 0) => Object.entries(conditions(f, e, c, dens)).map(([k, q]) => [k, q * ERREURS.parts[k].v]).filter(([k, v]) => k !== 'base' && v > 0.005).sort((a, b) => b[1] - a[1]).map(([k]) => ERREURS.parts[k].court);

/** Vitesse visée en un point : virage, chemin cassant, crête, visibilité. c = {hum, pluie, nuit, voile, vis} */
export function vLimite(f, e, al, pr, ro, kv, si, kappa, c) {
  const A = ALLURES[al], t = talent(f, e);
  const mu = adherence(f, e, si, pr, c);
  let v = Math.min(f.vmax, PRESSIONS[pr].vmax);
  const k = Math.abs(kappa);
  if (k > 1e-4) v = Math.min(v, Math.sqrt((A.grip * t * mu * G) / (k + (kv < 0 ? -kv * A.grip * mu : 0)))); // une bosse déleste les pneus
  v = Math.min(v, vConfort(f, e, ro) * A.casse * t);
  if (kv < -0.001) v = Math.min(v, Math.sqrt((G * 0.95 * A.crete) / -kv));
  else if (kv > 0.002) v = Math.min(v, Math.sqrt((11 * A.crete * f.travel) / kv));
  if (c.nuit > 0) v = Math.min(v, f.vmax + (f.nuit * (0.88 + 0.06 * al) - f.vmax) * c.nuit);
  if (c.pluie > 0) v = Math.min(v, f.vmax * (1 - 0.18 * c.pluie));
  if (c.voile > 0) v = Math.min(v, f.vmax * (1 - METEO.voile * Math.min(1.25, c.voile * f.brume)));
  if (c.vis) v = Math.min(v, c.vis);
  if (e.creve) v = Math.min(v, 9);
  return Math.max(v, 3);
}

/** Usure de la transmission par changement de rapport, à pleine charge. */
const USURE_PASSAGE = 0.9e-5;
/** Usure pendant dt. u : part d'adhérence utilisée (0..1), load : charge moteur (0..1), reg : régime (0..1), passages : rapports changés. */
export function user(f, e, al, pr, si, ro, c, v, u, load, dt, reg = 0.7, passages = 0) {
  const D = e.dmg, S = SURFACES[si], P = PNEUS[e.pneu], ds = v * dt;
  // Tourner vite coûte de l'essence même à faible charge ; pied levé, l'injection est coupée
  const watts = (load * 0.86 + (load > 0.02 ? 0.03 + 0.08 * reg * reg : 0)) * f.kw * 1000 * souffle(f, c);
  e.fuel = Math.max(0, e.fuel - (watts * dt * f.conso) / (0.3 * 34.2e6) - 0.0011 * dt);
  e.usure = Math.min(1, e.usure + (ds / 430e3) * S.wear * (1 - 0.35 * c.hum) * P.use[si] * PRESSIONS[pr].usure * (0.45 + 1.9 * u * u) * (masse(f, e) / 1950) * (1 + Math.max(0, c.temp - 25) * 0.012));
  const q = v / vConfort(f, e, ro), q3 = q * q * q;
  D.suspension = Math.min(1, D.suspension + 2.08e-5 * q3 * dt / f.robust);
  D.chassis = Math.min(1, D.chassis + 1.31e-5 * q3 * q * dt / f.chocs);
  const chaud = 1 + Math.max(0, c.temp - 24) * 0.02;
  D.moteur = Math.min(1, D.moteur + 0.73e-5 * (0.25 + 1.7 * load * load) * (0.62 + 0.6 * reg * reg) * f.usMoteur * (1 + 1.6 * D.refroid ** 2) * chaud * dt / f.robust);
  D.transmission = Math.min(1, D.transmission + 0.655e-5 * (0.25 + load * ((f.boite.variateur ? 1.1 * chaud : 0.8) + (si === 0 ? 0.9 : 0)) + 0.5 * ro) * dt / f.robust + (passages * USURE_PASSAGE * (0.4 + load)) / f.robust);
  D.refroid = Math.min(1, D.refroid + 0.7e-5 * (0.3 + load * 1.4) * chaud * (1 + METEO.encrasse * (c.sable || 0)) * dt / f.robust);
  e.fatigue = Math.min(1, e.fatigue + (dt / VEILLE) * ALLURES[al].effort * (0.8 + 0.55 * ro) * (1 + 0.35 * c.nuit) * (1 + Math.max(0, c.temp - 28) * 0.015));
}

/** Avaries possibles : organe touché, signe perçu par l'équipage, et fréquence par heure selon la voiture, le chemin et le temps. */
export const PANNES = [
  { id: 'surchauffe', organe: 'moteur', nom: 'Surchauffe du moteur', signe: 'La température du moteur grimpe', taux: (f, e, al, ro, si, c) => 0.034 * f.usMoteur ** 1.3 * ALLURES[al].effort ** 2 * (1 + Math.max(0, c.temp - 22) * 0.07) * (si === 0 ? 1.8 : 1) * (1 + 2.5 * e.dmg.refroid + 1.5 * e.dmg.moteur) / f.robust },
  { id: 'boite', organe: 'transmission', nom: 'Transmission qui claque', signe: 'La transmission fait un bruit suspect', taux: (f, e, al, ro, si) => 0.026 * (f.kw / 260) * ALLURES[al].effort * (0.6 + ro) * (si === 0 ? 1.8 : 1) * (1 + 2.5 * e.dmg.transmission) / f.robust },
  { id: 'amortisseur', organe: 'suspension', nom: 'Amortisseur percé', signe: 'Un amortisseur a lâché, l’arrière rebondit', taux: (f, e, al, ro) => 0.3 * ro ** 1.7 * ALLURES[al].casse ** 3 / (f.travel ** 3 * f.robust) * (1 + 2 * e.dmg.suspension) },
  { id: 'fuite', organe: 'refroid', nom: 'Fuite de liquide', signe: 'Une pierre a touché le radiateur, il goutte', taux: (f, e, al, ro, si) => (si === 2 ? 0.15 : si === 1 ? 0.045 : 0.012) * ALLURES[al].effort / f.chocs ** 1.3 },
  { id: 'noye', organe: 'moteur', nom: 'Eau dans le moteur', signe: 'Le moteur a des ratés depuis le gué', taux: (f, e, al, ro, si, c) => TERRAIN.noyade * (c.eau || 0) },
  { id: 'direction', organe: 'chassis', nom: 'Jeu dans la direction', signe: 'La direction prend du jeu', taux: (f, e, al, ro) => (0.01 + 0.07 * ro ** 1.5) * ALLURES[al].effort / f.chocs * (1 + 2 * e.dmg.chassis) },
];
/** Risque d'aspirer de l'eau dans un gué : hauteur de la crue, et vitesse au cube. */
export const noyade = (crue, v) => crue * (v / 8.3) ** 3;
/** Fréquence de chaque avarie, par heure. */
export const tauxAvaries = (f, e, al, ro, si, c) => PANNES.map((p) => AVARIES.frequence * p.taux(f, e, al, ro, si, c));
/** Tire une avarie : gravité réelle (cachée) et avis de l'équipage (0 à 2), qui peut se tromper. */
export function tirerAvarie(k, rand) {
  const g = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()), vraie = Math.exp(AVARIES.etalement * g()), vue = vraie * Math.exp(AVARIES.flou * g());
  return { k, pente: AVARIES.pente * vraie, avis: vue < AVARIES.avis[0] ? 0 : vue < AVARIES.avis[1] ? 1 : 2 };
}
/** Une avarie non réparée abîme son organe : dt en secondes, `menage` si l'on roule doucement. */
export function aggraver(e, dt, menage) { const a = e.avarie; if (!a) return; const o = PANNES[a.k].organe; e.dmg[o] = Math.min(1, e.dmg[o] + ((a.pente ?? AVARIES.pente * AVIS[a.avis].g) * dt * (menage ? AVARIES.menage : 1)) / 3600); }

/** Crevaisons attendues par mètre. */
export function risqueCrevaison(e, al, pr, si, ro, v) {
  return (1 / 900e3) * SURFACES[si].punct * PNEUS[e.pneu].punct * PRESSIONS[pr].punct * (0.4 + 1.5 * ro) * (0.5 + 2.6 * e.usure ** 3) * (0.35 + (v / 24) ** 2) * (0.7 + 0.15 * al);
}

// ---- Arrêts ----
/** Durées en secondes. Le mécano travaille pendant que l'équipage dort : on compte le plus long des deux. Attendre son tour laisse aussi dormir. */
export function dureeArret(f, e, op, attente = 0) {
  const essence = op.litres > 0 ? SERVICE.essence + op.litres / SERVICE.litresParSeconde : 0;
  const pneus = op.pneu >= 0 ? SERVICE.pneus : 0;
  let rep = 0;
  for (const o of ORGANES) rep += Math.max(0, e.dmg[o.id] - (op.cible?.[o.id] ?? 1));
  const reparation = rep * SERVICE.parDegat + (op.avarie ? SERVICE.avarie : 0);
  const repos = (op.repos || 0) * 60;
  const service = SERVICE.base + essence + pneus + reparation; // temps pendant lequel une place est occupée ; on dort ensuite un peu plus loin
  return { essence, pneus, reparation, repos, attente, service, total: SERVICE.base + essence + Math.max(attente + pneus + reparation, repos) };
}
export function appliquerArret(f, e, op) {
  if (op.litres > 0) e.fuel = Math.min(f.res, e.fuel + op.litres);
  if (op.pneu >= 0) {
    if (e.stock[op.pneu] > 0) { e.stock[op.pneu]--; e.usure = 0; } else e.usure = Math.min(e.usure, 0.45); // train de dépannage
    e.pneu = op.pneu; e.creve = 0; e.secours = f.secours;
  } else if (e.creve || e.secours < f.secours) { e.creve = 0; e.secours = f.secours; }
  if (op.cible) for (const o of ORGANES) e.dmg[o.id] = Math.min(e.dmg[o.id], op.cible[o.id] ?? 1);
  if (op.avarie) e.avarie = null;
  const min = op.repos || 0;
  e.fatigue *= Math.exp(-min / REPOS.constante);
}
/** Durée d'un arrêt au bord du chemin. `hasard` rend un nombre de 0 à 1 ; par défaut, durée moyenne. */
export function dureeIncident(genre, f, { dmg = {}, avarie = false, hasard = () => 0.5 } = {}) {
  const I = INCIDENTS[genre], al = VARIATION.min + VARIATION.alea * hasard();
  switch (genre) {
    case 'crevaison': return (I.base * al) / Math.sqrt(f.rep);
    case 'meche': return (I.base * al) / f.rep;
    case 'mecanique': { let t = 0; for (const o of ORGANES) t += Math.max(0, (dmg[o.id] ?? 0) - I.cible); return (I.base + (t * I.parDegat) / f.rep) * al + (avarie ? dureeIncident('avarie', f, { hasard }) : 0); } // une pièce qui a lâché demande son propre travail
    case 'avarie': return (I.base * al) / f.rep ** 0.8;
    case 'attente': return I.base * al;
    case 'erreur': return I.base + I.alea * hasard();
    case 'enlise': return (I.base + I.alea * hasard()) / Math.sqrt(f.rep);
    default: return I.base;
  }
}
/** Probabilité de rater une bifurcation de difficulté `diff` (0 à 1). */
export const risqueErreur = (fatigue, c, diff) => 0.076 * diff * (1 + 1.3 * fatigue ** 2 + 0.4 * c.nuit + 0.8 * (c.voile || 0));

// ---- Plan de course ----
export { REGLES_DEFAUT };

export function planDefaut(route, al = 2) {
  return {
    secteurs: route.secteurs.map(() => ({ al, pr: 1 })),
    bivouacs: route.bivouacs.map(() => ({ arret: 'auto', pneu: 'auto', reparer: 'auto', repos: 'auto', plein: 'auto', rival: 'plan' })),
    depart: 'milieu', regles: { ...REGLES_DEFAUT },
  };
}
export function nettoyerPlan(route, p) {
  const d = planDefaut(route), n = (v, lo, hi, def) => (Number.isFinite(+v) && v !== null && v !== '' ? clamp(Math.round(+v), lo, hi) : def);
  const un = (v, l, def) => (l.includes(v) ? v : def);
  d.secteurs = d.secteurs.map((q, i) => ({ al: n(p?.secteurs?.[i]?.al, 0, 4, q.al), pr: n(p?.secteurs?.[i]?.pr, 0, 2, q.pr) }));
  d.bivouacs = d.bivouacs.map((_, i) => {
    const b = p?.bivouacs?.[i] ?? {};
    return {
      arret: un(b.arret, ['auto', 'oui', 'non'], 'auto'),
      pneu: un(b.pneu, ['auto', 'garder', ...PNEUS.map((q) => q.id)], 'auto'),
      rival: un(b.rival, Object.keys(RIVAL), 'plan'),
      reparer: un(b.reparer, ['auto', 'non', 'rapide', 'complet'], 'auto'),
      repos: b.repos === 'auto' || b.repos === undefined ? 'auto' : n(b.repos, 0, 240, 'auto'),
      plein: b.plein === 'auto' || b.plein === undefined ? 'auto' : n(b.plein, 0, 100, 'auto'),
    };
  });
  d.depart = un(p?.depart, Object.keys(DEPARTS), d.depart);
  const r = p?.regles ?? {};
  d.regles = { duel: un(r.duel, Object.keys(CEDER), REGLES_DEFAUT.duel), meteo: n(r.meteo, 0, 2, REGLES_DEFAUT.meteo), pari: un(r.pari, Object.keys(PARIS), REGLES_DEFAUT.pari) }; for (const k in CONSIGNES) d.regles[k] = un(r[k], Object.keys(CONSIGNES[k]), REGLES_DEFAUT[k]); for (const k in BORNES) d.regles[k] = n(r[k], ...BORNES[k], REGLES_DEFAUT[k]);
  return d;
}

/** Effet des traces sur le risque de se tromper à une bifurcation : n voitures déjà passées, h humidité du sol (la pluie les efface). */
export const effetTraces = (n, h = 0) => TRACES.ouvreur + (TRACES.suivi - TRACES.ouvreur) * Math.min(1, n / TRACES.voitures) * (1 - 0.6 * h);

/** Mauvais temps : sol détrempé ou visibilité bouchée. C'est ce qui déclenche la consigne « meteo ». */
export const mauvaisTemps = (c) => Math.max(c.hum, c.voile || 0) >= METEO.mauvais;
/** Allure réellement tenue dans un secteur, consigne météo comprise. al : allure du plan, ou celle que le joueur vient d'ordonner. */
export const allureTenue = (plan, k, c, al = plan.secteurs[k].al) => Math.max(0, al - (mauvaisTemps(c) ? plan.regles.meteo : 0));

/** Litres nécessaires pour une distance, avec marge de sécurité. */
export function besoinEssence(route, plan, f, s0, s1) {
  let l = 0;
  for (const q of route.secteurs) {
    const d = Math.min(s1, q.s1) - Math.max(s0, q.s0); if (d <= 0) continue;
    l += (d / 1e5) * 0.8 * (43 + 60 * q.surf[0] + 9 * q.rough + q.deniv / 130) * f.conso * ((f.masse + KG_LITRE * 0.6 * f.res) / 2050) ** 0.75 * (0.8 + 0.1 * plan.secteurs[q.i].al);
  }
  return l;
}

/** Usure attendue du train monté sur une distance. */
export function usurePrevue(route, plan, e, s0, s1) {
  let u = 0;
  for (const q of route.secteurs) {
    const d = Math.min(s1, q.s1) - Math.max(s0, q.s0); if (d <= 0) continue;
    const p = plan.secteurs[q.i]; let w = 0; q.surf.forEach((v, i) => (w += v * SURFACES[i].wear * PNEUS[e.pneu].use[i]));
    u += (d / 430e3) * w * PRESSIONS[p.pr].usure * (0.62 + 0.17 * p.al);
  }
  return u;
}

/** Note de chaque pneu entre deux points : adhérence d'abord, puis usure, résistance et crevaisons. */
export function notesPneus(route, s0, s1, hum = 0) {
  const surf = SURFACES.map(() => 0);
  for (const q of route.secteurs) { const d = Math.min(s1, q.s1) - Math.max(s0, q.s0); if (d > 0) q.surf.forEach((v, i) => (surf[i] += (v * d) / (s1 - s0))); }
  return PNEUS.map((P) => {
    let sc = 0;
    surf.forEach((p, i) => { sc += p * (P.mu[i] * (1 + (SURFACES[i].wet.mu < 0.7 ? (P.boue - 1) * hum : 0)) - 0.06 * (P.use[i] - 1) - 0.35 * SURFACES[i].crr * (P.crr[i] - 1) * 10 - 0.05 * SURFACES[i].punct * P.punct); });
    return sc;
  });
}
/** Meilleur pneu en stock pour la suite du parcours. */
export function meilleurPneu(route, e, s0, s1, hum = 0) {
  let best = 1, bs = -1; notesPneus(route, s0, s1, hum).forEach((n, k) => { if (e.stock[k] && n > bs) { bs = n; best = k; } }); return best;
}
/** Écart de note entre deux pneus qui justifie de changer, si l'équipage est déjà arrêté. */
export const ECART_PNEU = 0.07;

/** Décide de l'arrêt au bivouac b, selon le plan et les consignes automatiques. null = on passe. hum : humidité prévue jusqu'aux bivouacs suivants. */
export function decisionBivouac(route, plan, f, e, b, hum = 0) {
  const p = plan.bivouacs[b], r = plan.regles, s = route.bivouacs[b].s;
  if (p.arret === 'non') return null;
  if (r.pari === 'sec') hum = 0; else if (r.pari === 'pluie') hum = Math.max(hum, 0.7);
  const nb = route.bivouacs.length, suivant = b + 1 < nb ? route.bivouacs[b + 1].s : route.total;
  const suivant2 = b + 2 < nb ? route.bivouacs[b + 2].s : route.total;
  const max = Math.max(...Object.values(e.dmg));
  const doitPneu = e.usure * 100 >= r.pneus || (r.pneus < 95 && e.usure + usurePrevue(route, plan, e, s, suivant) > 0.95) || (e.creve && !e.secours);
  const doitRep = max * 100 >= r.reparer || !!e.avarie, doitRepos = e.fatigue * 100 >= r.repos;
  const besoin = besoinEssence(route, plan, f, s, suivant) * 1.18 + 8, doitFuel = e.fuel < besoin;
  if (p.arret === 'auto' && !doitPneu && !doitRep && !doitRepos && !doitFuel && p.repos === 'auto') return null;
  const op = { litres: 0, pneu: -1, cible: null, repos: 0, avarie: !!e.avarie && p.reparer !== 'non' };
  // Essence : de quoi atteindre le bivouac suivant celui d'après si le réservoir le permet
  if (p.plein === 'auto') { const b2 = besoinEssence(route, plan, f, s, suivant2) * 1.15 + 8; op.litres = Math.max(0, Math.min(f.res, b2 <= f.res ? b2 : besoin) - e.fuel); }
  else op.litres = Math.max(0, (f.res * p.plein) / 100 - e.fuel);
  if (p.pneu === 'auto') {
    const k = meilleurPneu(route, e, s, suivant2, hum), n = notesPneus(route, s, suivant, hum);
    if (doitPneu || (e.usure > 0.45 && doitRep) || (e.stock[k] && n[k] - n[e.pneu] > ECART_PNEU)) op.pneu = k;
  }
  else if (p.pneu !== 'garder') op.pneu = iPneu(p.pneu);
  const cible = (seuil, fin) => Object.fromEntries(ORGANES.map((o) => [o.id, e.dmg[o.id] > seuil ? Math.min(e.dmg[o.id], fin) : 1]));
  if (p.reparer === 'complet') op.cible = cible(0.04, 0.03);
  else if (p.reparer === 'rapide') op.cible = cible(0.35, 0.25);
  else if (p.reparer === 'auto' && doitRep) op.cible = cible(Math.max(0.15, r.reparer / 100 - 0.2), 0.08);
  const reste = route.total - s;
  if (p.repos === 'auto') { if (doitRepos) op.repos = reste < 250e3 ? REPOS.court : e.fatigue > 0.75 ? REPOS.long : REPOS.normal; } else op.repos = p.repos;
  // Le mécano et l'équipage travaillent en parallèle : on répare pendant une pause, et on dort pendant les réparations
  if (op.repos && p.reparer === 'auto' && !op.cible && max * 100 >= r.reparer * 0.4) op.cible = cible(Math.max(0.12, r.reparer / 100 - 0.3), 0.1);
  if (!op.repos && p.repos === 'auto' && e.fatigue > 0.15) { const d = dureeArret(f, e, op), libre = Math.floor((d.pneus + d.reparation) / 60); if (libre >= 5) op.repos = libre; }
  return op;
}
