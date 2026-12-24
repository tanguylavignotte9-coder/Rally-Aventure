// Échelles de lecture : des mots à la place des pourcentages. Chaque cran est [borne haute, mot]. L'interface les affiche, le wiki les explique.
import { VEHICULES, OPTIONS, CLES_OPTIONS, fiche, SETUP_DEFAUT } from './catalog.js';

const FIN = Infinity;
export const ECHELLES = {
  carburant: { nom: 'Carburant', inverse: true, crans: [[0.1, 'presque vide'], [0.3, 'bas'], [0.6, 'à moitié'], [0.85, 'bien rempli'], [FIN, 'plein']] },
  autonomie: { nom: 'Autonomie', inverse: true, crans: [[1, 'insuffisante'], [1.15, 'très juste'], [1.45, 'juste'], [2, 'bonne'], [FIN, 'large']] },
  usure: { nom: 'Pneus', crans: [[0.12, 'neufs'], [0.4, 'bons'], [0.62, 'entamés'], [0.82, 'usés'], [FIN, 'à bout']] },
  fatigue: { nom: 'Fatigue', crans: [[0.15, 'frais'], [0.4, 'en forme'], [0.6, 'entamé'], [0.8, 'fatigué'], [FIN, 'épuisé']] },
  degats: { nom: 'Mécanique', crans: [[0.1, 'intact'], [0.3, 'marqué'], [0.55, 'abîmé'], [0.8, 'très abîmé'], [FIN, 'près de casser']] },
  pluie: { nom: 'Pluie', crans: [[0.1, 'improbable'], [0.35, 'peu probable'], [0.65, 'possible'], [0.9, 'probable'], [FIN, 'très probable']] },
  confiance: { nom: 'Prévision', crans: [[0.25, 'très incertaine'], [0.5, 'incertaine'], [0.8, 'assez sûre'], [FIN, 'sûre']] },
  temperature: { nom: 'Température', crans: [[5, 'glacial'], [14, 'frais'], [26, 'doux'], [33, 'chaud'], [FIN, 'très chaud']] },
  rythme: { nom: 'Rythme', crans: [[-0.15, 'très lent'], [-0.05, 'lent'], [0.05, 'moyen'], [0.15, 'rapide'], [FIN, 'très rapide']] },
  gain: { nom: 'Temps gagné ou perdu', crans: [[120, 'à peine'], [480, 'un peu'], [1500, 'nettement'], [3600, 'beaucoup'], [FIN, 'énormément']] },
  danger: { nom: 'Risque en plus ou en moins', crans: [[0.35, 'à peine'], [1.2, 'un peu'], [3, 'nettement'], [7, 'beaucoup'], [FIN, 'énormément']] },
  global: { nom: 'Risque du plan', crans: [[8, 'serein'], [13, 'mesuré'], [19, 'joueur'], [30, 'téméraire'], [FIN, 'insensé']] },
  crevaisons: { nom: 'Crevaisons', crans: [[1, 'rares'], [2.5, 'quelques-unes'], [5, 'fréquentes'], [FIN, 'à répétition']] },
  sorties: { nom: 'Fautes de pilotage', crans: [[2, 'rares'], [5, 'quelques-unes'], [9, 'fréquentes'], [FIN, 'à répétition']] },
};
/** Numéro du cran atteint, à partir de 0. */
export const cran = (k, v) => ECHELLES[k].crans.findIndex(([m]) => v < m || m === FIN);
export const mot = (k, v) => ECHELLES[k].crans[cran(k, v)][1];

/** Note de 1 à 5 d'une valeur comparée à la moyenne du parcours : 3 est la moyenne. */
export const relatif = (v, moyenne) => Math.max(1, Math.min(5, Math.round(1 + (2 * v) / Math.max(1e-9, moyenne))));

/** Effets d'une option, en tendances : { nom, sens (+1 plus, -1 moins), fort, bon }. Les valeurs exactes sont dans le wiki. */
const TENDANCES = { kw: ['puissance', 1, 0.11], usure: ['usure du moteur', -1, 0.3], conso: ['consommation', -1, 0.06], travel: ['débattement', 1, 0.1], grip: ['adhérence', 1, 0.03], robust: ['résistance aux chocs', 1, 0.3], res: ['capacité', 1, 0.3], rep: ['réparations en route', 1, 0.45] };
export function tendances(o) {
  const l = []; for (const k in TENDANCES) { const [nom, bien, fort] = TENDANCES[k], d = (o[k] ?? 1) - 1; if (Math.abs(d) > 1e-6) l.push({ nom, sens: Math.sign(d), fort: Math.abs(d) >= fort, bon: Math.sign(d) === bien }); }
  if (o.kg) l.push({ nom: 'poids', sens: 1, fort: o.kg >= 60, bon: false }); return l;
}

// ---- Profil d'une voiture, relatif à tout ce que le jeu permet ----
/** Qualités d'une voiture équipée. Une valeur plus grande est toujours meilleure. */
export const QUALITES = [
  { id: 'reprises', nom: 'Reprises', aide: 'puissance rapportée au poids', v: (f) => f.kw / f.masse },
  { id: 'pointe', nom: 'Vitesse de pointe', aide: 'utile sur les longues lignes droites', v: (f) => f.vmax },
  { id: 'motricite', nom: 'Motricité', aide: 'pour grimper et sortir du sable ou de la boue', v: (f) => (f.mot / 4) * (1 - 0.12 * (f.masse / 2000)) },
  { id: 'agilite', nom: 'Virages', aide: 'adhérence des réglages et légèreté', v: (f) => f.grip * (1 - 0.05 * (f.masse / 2000)) },
  { id: 'cassant', nom: 'Chemins cassants', aide: 'débattement des suspensions', v: (f) => f.travel },
  { id: 'solidite', nom: 'Solidité', aide: 'résistance aux chocs et à l’usure', v: (f) => f.robust * 0.6 + f.chocs * 0.4 - 0.15 * (f.usMoteur - 1) },
  { id: 'autonomie', nom: 'Autonomie', aide: 'distance avec un plein', v: (f) => f.res / f.conso / (f.masse / 2050) ** 0.75 },
  { id: 'nuit', nom: 'Vision de nuit', aide: 'portée de l’éclairage', v: (f) => f.nuit },
];
/** Bornes de chaque qualité : la pire et la meilleure voiture possibles, tous équipements confondus. */
const BORNES = (() => {
  const L = []; for (const v of VEHICULES) for (const p of [[0, 0], [1, 1], [2, 2], [0, 2], [2, 0]]) L.push(fiche({ ...SETUP_DEFAUT, vehicule: v.id, ...Object.fromEntries(CLES_OPTIONS.map((k, i) => [k, OPTIONS[k].choix[Math.min(OPTIONS[k].choix.length - 1, p[i % 2])].id])) }));
  return Object.fromEntries(QUALITES.map((q) => { const w = L.map(q.v); return [q.id, [Math.min(...w), Math.max(...w)]]; }));
})();
/** Note de chaque qualité, de 1 à 5. */
export const profil = (f) => QUALITES.map((q) => { const [a, b] = BORNES[q.id]; return { ...q, note: Math.max(1, Math.min(5, 1 + Math.round(((q.v(f) - a) / (b - a)) * 4))) }; });
