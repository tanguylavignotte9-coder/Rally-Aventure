// Matériel, équipages, budget. Les coûts sont en k€.
import { clamp } from './rng.js';
import { RESERVE } from './regles.js';

export const BUDGET = 900;

export const VEHICULES = [
  { id: 'fennec', nom: 'Fennec', type: 'SSV léger', cout: 270, kw: 158, masse: 1090, cda: 1.15, vmax: 39, mot: 4, emp: 2.35, travel: 1.12, res: 170, conso: 0.96, robust: 0.9, larg: 1.75,
    desc: 'Petit, agile et sobre. Vif dans les virages et léger sur le sable, mais vite plafonné en ligne droite.', plus: ['Agile en montagne et en forêt', 'Consomme peu', 'Laisse du budget'], moins: ['Vitesse de pointe', 'Moins solide'] },
  { id: 'sirocco', nom: 'Sirocco', type: 'Buggy 2 roues motrices', cout: 370, kw: 272, masse: 1530, cda: 1.35, vmax: 49, mot: 2, emp: 2.9, travel: 1.17, res: 320, conso: 1.04, robust: 1, larg: 2.05,
    desc: 'Grands débattements et grosse vitesse de pointe. Souffre dès que ça grimpe ou que ça glisse.', plus: ['Rapide en ligne droite', 'Avale les bosses'], moins: ['Motricité en côte, sable et boue'] },
  { id: 'atlas', nom: 'Atlas', type: 'Proto 4x4', cout: 370, kw: 268, masse: 1840, cda: 1.3, vmax: 46, mot: 4, emp: 2.8, travel: 1, res: 340, conso: 1.08, robust: 1.08, larg: 2.0,
    desc: 'Le choix polyvalent : à l’aise partout, sans point faible. Idéal pour débuter.', plus: ['Polyvalent', 'Bonne motricité'], moins: ['Aucun domaine où il domine'] },
  { id: 'harmattan', nom: 'Harmattan', type: 'Pick-up V8', cout: 410, kw: 305, masse: 2030, cda: 1.45, vmax: 47, mot: 4, emp: 3.0, travel: 1.03, res: 430, conso: 1.2, robust: 1.28, larg: 2.1,
    desc: 'Puissant et increvable, mais lourd et gourmand. Fait pour attaquer longtemps.', plus: ['Puissance', 'Très robuste'], moins: ['Lourd dans les virages', 'Consommation'] },
];

// Les descriptions ne contiennent aucun chiffre : `effets` les écrit à partir des vraies valeurs.
const opt = (id, nom, cout, desc, e = {}) => ({ id, nom, cout, desc, ...e });
const EFFETS = { kw: 'puissance', usure: 'usure du moteur', conso: 'consommation', travel: 'débattement', grip: 'adhérence', robust: 'résistance aux chocs', res: 'capacité', rep: 'vitesse de réparation en route' };
/** Effets chiffrés d'une option, prêts à afficher. */
export function effets(o) {
  const l = []; for (const k in EFFETS) { const p = Math.round(((o[k] ?? 1) - 1) * 1000) / 10; if (p) l.push(`${EFFETS[k]} ${p > 0 ? '+' : '−'}${String(Math.abs(p)).replace('.', ',')} %`); }
  if (o.nuit) l.push(`environ ${Math.round(o.nuit * 3.6)} km/h la nuit`); if (o.kg) l.push(`+${o.kg} kg`);
  return l.join(', ');
}
export const OPTIONS = {
  moteur: { nom: 'Préparation moteur', choix: [
    opt('fiable', 'Endurance', 0, 'Moins puissant, mais dure plus longtemps.', { kw: 0.91, usure: 0.75, conso: 0.96 }),
    opt('standard', 'Standard', 15, 'Réglage d’origine.', { kw: 1, usure: 1, conso: 1 }),
    opt('course', 'Course', 40, 'Plus puissant, mais s’use plus vite et boit davantage.', { kw: 1.13, usure: 1.35, conso: 1.07 }) ] },
  suspension: { nom: 'Suspension', choix: [
    opt('route', 'Ferme', 20, 'Plus d’adhérence en virage, mais tape sur les chemins cassants.', { travel: 0.92, grip: 1.035 }),
    opt('mixte', 'Mixte', 40, 'Compromis.', { travel: 1, grip: 1 }),
    opt('raid', 'Grand raid', 100, 'Avale les trous et protège la mécanique. Un peu molle en virage.', { travel: 1.13, grip: 0.985 }) ] },
  protection: { nom: 'Protections', choix: [
    opt('legere', 'Légères', 0, 'Aucun poids en plus.', { kg: 0, robust: 1 }),
    opt('blindee', 'Renforcées', 25, 'Réduit nettement les dégâts des chocs.', { kg: 60, robust: 1.5 }) ] },
  reservoir: { nom: 'Réservoir', choix: [
    opt('court', 'Standard', 0, 'Capacité d’origine.', { res: 1, kg: 0 }),
    opt('long', 'Longue distance', 20, 'Permet de sauter un bivouac.', { res: 1.35, kg: 25 }) ] },
  phares: { nom: 'Éclairage', choix: [
    opt('serie', 'De base', 0, 'Il faudra lever le pied la nuit.', { nuit: 27 }),
    opt('rampe', 'Rampe LED', 40, 'Rouler correctement la nuit.', { nuit: 33 }),
    opt('laser', 'Laser longue portée', 95, 'La nuit ne ralentit presque plus.', { nuit: 41 }) ] },
  pieces: { nom: 'Pièces embarquées', choix: [
    opt('mini', 'Trousse légère', 0, 'Réparations en bord de route très lentes.', { rep: 0.6, kg: 0 }),
    opt('kit', 'Kit raid', 20, 'Réparations correctes en bord de route.', { rep: 1, kg: 35 }),
    opt('atelier', 'Atelier mobile', 45, 'Réparations rapides partout.', { rep: 1.5, kg: 80 }) ] },
};

// Coefficients par surface : sable, gravier, roche, terre, terre dure, goudron
export const PNEUS = [
  { id: 'sable', nom: 'Sable', couleur: '#e8b04b', mu: [1.1, 0.96, 0.92, 0.98, 0.95, 0.9], crr: [0.78, 1, 1.05, 1, 1.05, 1.15], use: [0.8, 1.15, 1.5, 1.05, 1.15, 1.5], punct: 1.35, boue: 1.0, desc: 'Flotte sur le sable. Fragile sur la roche et le goudron.' },
  { id: 'mixte', nom: 'Mixte', couleur: '#7fb2d9', mu: [1, 1, 1, 1, 1, 1], crr: [1, 1, 1, 1, 1, 1], use: [1, 1, 1, 1, 1, 1], punct: 1, boue: 1, desc: 'Correct partout.' },
  { id: 'dur', nom: 'Renforcé', couleur: '#b98a74', mu: [0.93, 1, 1.05, 0.97, 1.02, 1.05], crr: [1.18, 1.03, 1, 1.03, 1, 0.95], use: [0.9, 0.72, 0.62, 0.75, 0.7, 0.6], punct: 0.5, boue: 0.92, desc: 'Résiste aux cailloux et au goudron, dure longtemps. S’enfonce dans le sable.' },
  { id: 'boue', nom: 'Boue', couleur: '#8fbf7a', mu: [1, 1.01, 0.93, 1.05, 0.93, 0.88], crr: [1.03, 1.05, 1.1, 1.03, 1.1, 1.2], use: [1, 1.15, 1.45, 0.95, 1.3, 1.6], punct: 1.05, boue: 1.25, desc: 'Pour la terre et la pluie. S’use vite sur le dur.' },
];
export const iPneu = (id) => Math.max(0, PNEUS.findIndex((p) => p.id === id));

// vit : niveau de pilotage ; endu : résistance à la fatigue ; froid : régularité ; meca : ménage et répare
export const PILOTES = [
  { id: 'lenoir', nom: 'Alix Lenoir', cout: 30, vit: 0.955, endu: 1, froid: 0.93, meca: 1, desc: 'Débute au plus haut niveau : encore lent et irrégulier, mais bon marché.' },
  { id: 'benali', nom: 'Sami Benali', cout: 110, vit: 0.975, endu: 1.2, froid: 1.05, meca: 1, desc: 'Infatigable : tient très longtemps sans repos.' },
  { id: 'okafor', nom: 'Dara Okafor', cout: 100, vit: 0.985, endu: 1.05, froid: 1.1, meca: 1.3, desc: 'Ancien mécano : ménage la voiture et répare vite.' },
  { id: 'lindqvist', nom: 'Kim Lindqvist', cout: 160, vit: 1.0, endu: 1.05, froid: 1.45, meca: 1, desc: 'Sang-froid à toute épreuve, presque jamais d’erreur.' },
  { id: 'valtez', nom: 'Noa Valtez', cout: 140, vit: 1.05, endu: 1, froid: 1.15, meca: 0.95, desc: 'Le plus rapide du plateau, mais roule tout près de la limite : beaucoup de temps gagné, beaucoup de casse.' },
];
export const COPILOTES = [
  { id: 'petit', nom: 'Lou Petit', cout: 20, nav: 0.9, meca: 0.95, endu: 1, desc: 'Lecture correcte des notes.' },
  { id: 'haddad', nom: 'Nour Haddad', cout: 60, nav: 1.35, meca: 0.95, endu: 1, desc: 'Ne se trompe quasiment jamais de chemin.' },
  { id: 'costa', nom: 'Andrea Costa', cout: 40, nav: 1, meca: 1.35, endu: 1, desc: 'Mécanicien : réparations nettement plus rapides.' },
  { id: 'moreau', nom: 'Charlie Moreau', cout: 75, nav: 1, meca: 1, endu: 1.1, desc: 'Prend soin du pilote, qui se fatigue moins.' },
];

export const CLES_OPTIONS = Object.keys(OPTIONS);
const find = (l, id) => l.find((e) => e.id === id) ?? l[0];

export const SETUP_DEFAUT = { vehicule: 'atlas', moteur: 'standard', suspension: 'raid', protection: 'blindee', reservoir: 'court', phares: 'rampe', pieces: 'kit', secours: 2, pilote: 'okafor', copilote: 'haddad', pneuDepart: 'mixte', stock: { sable: 1, mixte: 4, dur: 2, boue: 0 } };

export function nettoyerSetup(x = {}) {
  const o = {}, d = SETUP_DEFAUT, id = (l, v, def) => (l.some((e) => e.id === v) ? v : def);
  o.vehicule = id(VEHICULES, x.vehicule, d.vehicule);
  for (const k of CLES_OPTIONS) o[k] = id(OPTIONS[k].choix, x[k], d[k]);
  o.pilote = id(PILOTES, x.pilote, d.pilote); o.copilote = id(COPILOTES, x.copilote, d.copilote);
  o.pneuDepart = id(PNEUS, x.pneuDepart, d.pneuDepart);
  o.secours = clamp(Math.round(+x.secours || 0), 0, RESERVE.secoursMax);
  o.stock = {}; for (const p of PNEUS) o.stock[p.id] = clamp(Math.round(+(x.stock?.[p.id] ?? d.stock[p.id]) || 0), 0, RESERVE.trainsMax);
  return o;
}
export function coutSetup(s) {
  let c = find(VEHICULES, s.vehicule).cout + find(PILOTES, s.pilote).cout + find(COPILOTES, s.copilote).cout + s.secours * RESERVE.secoursCout;
  for (const k of CLES_OPTIONS) c += find(OPTIONS[k].choix, s[k]).cout;
  for (const p of PNEUS) c += (s.stock[p.id] || 0) * RESERVE.trainCout;
  return c;
}

/** Fiche technique complète calculée à partir de la configuration. */
export function fiche(setup) {
  const v = find(VEHICULES, setup.vehicule), o = {};
  for (const k of CLES_OPTIONS) o[k] = find(OPTIONS[k].choix, setup[k]);
  const pil = find(PILOTES, setup.pilote), cop = find(COPILOTES, setup.copilote);
  return {
    v, pil, cop, type: v.id,
    kw: v.kw * o.moteur.kw, masse: v.masse + 170 + o.protection.kg + o.reservoir.kg + o.pieces.kg + setup.secours * RESERVE.secoursKg,
    cda: v.cda, vmax: v.vmax, mot: v.mot, L: v.emp, a: v.emp * (v.mot === 2 ? 0.56 : 0.5), h: 0.72, larg: v.larg, long: v.emp + 1.35,
    travel: v.travel * o.suspension.travel, grip: o.suspension.grip,
    res: Math.round(v.res * o.reservoir.res), conso: v.conso * o.moteur.conso,
    robust: v.robust, chocs: v.robust * o.protection.robust, usMoteur: o.moteur.usure,
    nuit: o.phares.nuit, rep: o.pieces.rep, secours: setup.secours,
    vit: pil.vit, endu: pil.endu * cop.endu, froid: pil.froid, soin: pil.meca, meca: (pil.meca + cop.meca) / 2, nav: cop.nav,
  };
}
