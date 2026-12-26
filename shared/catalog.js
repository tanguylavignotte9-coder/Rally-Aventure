// Matériel et budget. Tous les équipages se valent : seuls le matériel et la stratégie font la différence. Les coûts sont en k€.
import { clamp } from './rng.js';
import { RESERVE } from './regles.js';

export const BUDGET = 640;

// boite : vitesses atteintes au régime maximal de chaque rapport (m/s ; variateur : démultiplication la plus courte, puis la plus longue) ; coupure (s) à chaque passage ;
// ralenti et max en tr/min ; pic : régime de puissance maximale ; forme : plus elle est basse, plus le moteur est souple
export const VEHICULES = [
  { id: 'fennec', nom: 'Fennec', type: 'SSV léger', cout: 270, kw: 158, masse: 1010, cda: 1.15, vmax: 39, mot: 4, emp: 2.35, travel: 1.09, res: 130, conso: 0.96, robust: 0.9, larg: 1.75,
    boite: { nom: 'Variateur à courroie', variateur: true, vitesses: [8, 42], coupure: 0, ralenti: 1500, max: 8600, pic: 0.86, forme: 1.5, rendement: 0.9 },
    desc: 'Petit, agile et sobre. Vif dans les virages et léger sur le sable, mais vite plafonné en ligne droite.', plus: ['Agile en montagne et en forêt', 'Consomme peu', 'Laisse du budget'], moins: ['Vitesse de pointe', 'Moins solide', 'Courroie sensible à la chaleur'] },
  { id: 'sirocco', nom: 'Sirocco', type: 'Buggy 2 roues motrices', cout: 370, kw: 243, masse: 1460, cda: 1.35, vmax: 49, mot: 2, emp: 2.9, travel: 1.13, res: 225, conso: 1.04, robust: 1, larg: 2.05,
    boite: { nom: 'Boîte séquentielle', vitesses: [14.5, 21, 28, 35.5, 43, 51.5], coupure: 0.1, ralenti: 1050, max: 7400, pic: 0.9, forme: 1.5, rendement: 1 },
    desc: 'Grands débattements et grosse vitesse de pointe. Souffre dès que ça grimpe ou que ça glisse.', plus: ['Rapide en ligne droite', 'Avale les bosses', 'Change de rapport très vite'], moins: ['Motricité en côte, sable et boue'] },
  { id: 'atlas', nom: 'Atlas', type: 'Proto 4x4', cout: 360, kw: 284, masse: 1660, cda: 1.3, vmax: 47, mot: 4, emp: 2.8, travel: 1.02, res: 250, conso: 1.08, robust: 1.08, larg: 2.0,
    boite: { nom: 'Boîte séquentielle', vitesses: [12.5, 18.5, 25.5, 33, 41, 49.5], coupure: 0.13, ralenti: 950, max: 7000, pic: 0.84, forme: 1.6, rendement: 1 },
    desc: 'Le choix polyvalent : à l’aise partout, sans point faible. Idéal pour débuter.', plus: ['Polyvalent', 'Bonne motricité'], moins: ['Aucun domaine où il domine'] },
  { id: 'harmattan', nom: 'Harmattan', type: 'Pick-up V8', cout: 390, kw: 312, masse: 1880, cda: 1.45, vmax: 47, mot: 4, emp: 3.0, travel: 1.01, res: 320, conso: 1.2, robust: 1.28, larg: 2.1,
    boite: { nom: 'Boîte manuelle renforcée', vitesses: [13, 20.5, 29.5, 39.5, 50], coupure: 0.24, ralenti: 780, max: 6300, pic: 0.82, forme: 1.15, rendement: 1 },
    desc: 'Puissant et increvable, mais lourd et gourmand. Fait pour attaquer longtemps.', plus: ['Puissance', 'Très robuste', 'Moteur souple'], moins: ['Lourd dans les virages', 'Consommation', 'Changements de rapport lents'] },
];

// Les descriptions ne contiennent aucun chiffre : `effets` les écrit à partir des vraies valeurs.
const opt = (id, nom, cout, desc, e = {}) => ({ id, nom, cout, desc, ...e });
const EFFETS = { kw: 'puissance', usure: 'usure du moteur', conso: 'consommation', travel: 'débattement', grip: 'adhérence', robust: 'résistance aux chocs', res: 'capacité', rep: 'vitesse de réparation en route' };
/** Effets chiffrés d'une option, prêts à afficher. */
export function effets(o) {
  const l = []; for (const k in EFFETS) { const p = Math.round(((o[k] ?? 1) - 1) * 1000) / 10; if (p) l.push(`${EFFETS[k]} ${p > 0 ? '+' : '−'}${String(Math.abs(p)).replace('.', ',')} %`); }
  if (o.air) l.push(`${o.air > 1 ? 'plus' : 'moins'} sensible à l’altitude (${o.air > 1 ? '+' : '−'}${Math.round(Math.abs(o.air - 1) * 100)} %)`);
  if (o.nuit) l.push(`environ ${Math.round(o.nuit * 3.6)} km/h la nuit`); if (o.brume && o.brume !== 1) l.push(`gêne du brouillard${o.brume > 1 ? ' et, la nuit, de la poussière' : ''} ${o.brume > 1 ? '+' : '−'}${Math.round(Math.abs(o.brume - 1) * 100)} %`); if (o.kg) l.push(`+${o.kg} kg`);
  return l.join(', ');
}
// Chaque option forte a un défaut : aucune n'est bonne sur tous les parcours (vérifié par `npm run meta`).
export const OPTIONS = {
  moteur: { nom: 'Préparation moteur', choix: [
    opt('fiable', 'Endurance', 0, 'Moins puissant, mais sobre, rarement en panne et peu sensible à l’altitude.', { kw: 0.8, air: 0.7, usure: 0.85, conso: 0.95 }),
    opt('standard', 'Standard', 25, 'Réglage d’origine.', { kw: 1, usure: 1, conso: 1 }),
    opt('course', 'Course', 50, 'Très puissant. Boit davantage, chauffe, tombe plus souvent en panne et s’essouffle en altitude.', { kw: 1.28, air: 1.4, usure: 1.25, conso: 1.06 }) ] },
  suspension: { nom: 'Suspension', choix: [
    opt('route', 'Ferme', 40, 'Précise en virage. Tape dès que le chemin se dégrade.', { travel: 0.95, grip: 1.05 }),
    opt('mixte', 'Mixte', 25, 'Entre les deux.', { travel: 1, grip: 1 }),
    opt('raid', 'Grand raid', 65, 'Avale les trous, mais lourde et molle en virage.', { travel: 1.07, grip: 0.965, kg: 60 }) ] },
  protection: { nom: 'Protections', choix: [
    opt('legere', 'Légères', 0, 'Aucun poids en plus, mais chaque choc se paie.', { kg: 0, robust: 1 }),
    opt('blindee', 'Renforcées', 35, 'Encaisse les chocs et les pierres. Lourd.', { kg: 145, robust: 1.42 }) ] },
  reservoir: { nom: 'Réservoir', choix: [
    opt('court', 'Standard', 0, 'Capacité d’origine.', { res: 1, kg: 0 }),
    opt('long', 'Longue distance', 32, 'Permet de sauter un bivouac, au prix d’une voiture alourdie quand il est plein.', { res: 1.5, kg: 60 }) ] },
  phares: { nom: 'Éclairage', choix: [
    opt('serie', 'De base', 0, 'Il faudra lever le pied la nuit.', { nuit: 28, brume: 1 }),
    opt('large', 'Large faisceau', 45, 'Éclaire bas et large : perce le brouillard, mais porte moins loin.', { nuit: 31, brume: 0.5 }),
    opt('laser', 'Longue portée', 85, 'Voit très loin par nuit claire. Éblouit dans le brouillard et, la nuit, dans la poussière.', { nuit: 41, brume: 1.25 }) ] },
  pieces: { nom: 'Pièces embarquées', choix: [
    opt('mini', 'Trousse légère', 0, 'Rien en trop, mais les réparations en route s’éternisent.', { rep: 0.85, kg: 0 }),
    opt('kit', 'Kit raid', 20, 'De quoi se dépanner.', { rep: 1, kg: 45 }),
    opt('atelier', 'Atelier mobile', 55, 'Répare vite partout. Pèse lourd toute la course.', { rep: 1.3, kg: 150 }) ] },
};

// Coefficients par surface : sable, gravier, roche, terre, terre dure, goudron
export const PNEUS = [
  { id: 'sable', nom: 'Sable', couleur: '#e8b04b', mu: [1.1, 0.96, 0.92, 0.98, 0.95, 0.9], crr: [0.78, 1, 1.05, 1, 1.05, 1.15], use: [0.8, 1.15, 1.5, 1.05, 1.15, 1.5], punct: 1.35, boue: 1.0, desc: 'Flotte sur le sable. Fragile sur la roche et le goudron.' },
  { id: 'mixte', nom: 'Mixte', couleur: '#7fb2d9', mu: [1, 1, 1, 1, 1, 1], crr: [1, 1, 1, 1, 1, 1], use: [1, 1, 1, 1, 1, 1], punct: 1, boue: 1, desc: 'Correct partout.' },
  { id: 'dur', nom: 'Renforcé', couleur: '#b98a74', mu: [0.93, 1, 1.05, 0.97, 1.02, 1.05], crr: [1.18, 1.03, 1, 1.03, 1, 0.95], use: [0.9, 0.72, 0.62, 0.75, 0.7, 0.6], punct: 0.5, boue: 0.92, desc: 'Résiste aux cailloux et au goudron, dure longtemps. S’enfonce dans le sable.' },
  { id: 'boue', nom: 'Boue', couleur: '#8fbf7a', mu: [1, 1.01, 0.93, 1.05, 0.93, 0.88], crr: [1.03, 1.05, 1.1, 1.03, 1.1, 1.2], use: [1, 1.15, 1.45, 0.95, 1.3, 1.6], punct: 1.05, boue: 1.25, desc: 'Pour la terre et la pluie. S’use vite sur le dur.' },
];
export const iPneu = (id) => Math.max(0, PNEUS.findIndex((p) => p.id === id));

export const CLES_OPTIONS = Object.keys(OPTIONS);
const find = (l, id) => l.find((e) => e.id === id) ?? l[0];

export const SETUP_DEFAUT = { vehicule: 'atlas', moteur: 'standard', suspension: 'mixte', protection: 'legere', reservoir: 'court', phares: 'large', pieces: 'kit', secours: 2, pneuDepart: 'mixte', stock: { sable: 1, mixte: 4, dur: 2, boue: 0 } };

export function nettoyerSetup(x = {}) {
  const o = {}, d = SETUP_DEFAUT, id = (l, v, def) => (l.some((e) => e.id === v) ? v : def);
  o.vehicule = id(VEHICULES, x.vehicule, d.vehicule);
  for (const k of CLES_OPTIONS) o[k] = id(OPTIONS[k].choix, x[k], d[k]);
  o.pneuDepart = id(PNEUS, x.pneuDepart, d.pneuDepart);
  o.secours = clamp(Math.round(+x.secours || 0), 0, RESERVE.secoursMax);
  o.stock = {}; for (const p of PNEUS) o.stock[p.id] = clamp(Math.round(+(x.stock?.[p.id] ?? d.stock[p.id]) || 0), 0, RESERVE.trainsMax);
  return o;
}
export function coutSetup(s) {
  let c = find(VEHICULES, s.vehicule).cout + s.secours * RESERVE.secoursCout;
  for (const k of CLES_OPTIONS) c += find(OPTIONS[k].choix, s[k]).cout;
  for (const p of PNEUS) c += (s.stock[p.id] || 0) * RESERVE.trainCout;
  return c;
}

/** Fiche technique complète calculée à partir de la configuration. */
export function fiche(setup) {
  const v = find(VEHICULES, setup.vehicule), o = {};
  for (const k of CLES_OPTIONS) o[k] = find(OPTIONS[k].choix, setup[k]);
  const masse = v.masse + 170 + (o.suspension.kg ?? 0) + o.protection.kg + o.reservoir.kg + o.pieces.kg + setup.secours * RESERVE.secoursKg;
  return {
    v, type: v.id, boite: v.boite, kw: v.kw * o.moteur.kw, masse, appui: (1950 / masse) ** 0.06, // une voiture lourde demande plus à ses pneus en virage
    cda: v.cda, vmax: v.vmax, mot: v.mot, L: v.emp, a: v.emp * (v.mot === 2 ? 0.56 : 0.5), h: 0.72, larg: v.larg, long: v.emp + 1.35,
    travel: v.travel * o.suspension.travel, grip: o.suspension.grip,
    res: Math.round(v.res * o.reservoir.res), conso: v.conso * o.moteur.conso,
    robust: v.robust, chocs: v.robust * o.protection.robust, usMoteur: o.moteur.usure, air: o.moteur.air ?? 1,
    nuit: o.phares.nuit, brume: o.phares.brume, rep: o.pieces.rep, secours: setup.secours,
  };
}
