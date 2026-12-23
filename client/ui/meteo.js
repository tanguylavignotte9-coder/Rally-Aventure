// Affichage de la météo : icônes, bande des secteurs à venir, radar « plus tôt / plus tard ».
import { h, s } from '/util.js';
import { prevision, tempsPrevu } from '/shared/weather.js';
import { mot } from '/shared/echelles.js';

const NUAGE = 'M7 18h11a4 4 0 0 0 .6-7.95A6 6 0 0 0 7.2 9.2 4.5 4.5 0 0 0 7 18z';
const DESSINS = {
  clair: [['circle', { cx: 12, cy: 12, r: 4.5, fill: '#ffc531' }], ['path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', stroke: '#ffc531', 'stroke-width': 2, 'stroke-linecap': 'round' }]],
  nuit: [['path', { d: 'M15 3a9 9 0 1 0 6 13A8 8 0 0 1 15 3z', fill: '#aebdff' }]],
  couvert: [['path', { d: NUAGE, fill: '#a9b8b6' }]],
  pluie: [['path', { d: NUAGE, fill: '#a9b8b6', transform: 'translate(0 -4)' }], ['path', { d: 'M8 17l-1.5 4M13 17l-1.5 4M18 17l-1.5 4', stroke: '#5aa6ff', 'stroke-width': 2.2, 'stroke-linecap': 'round' }]],
  orage: [['path', { d: NUAGE, fill: '#8796a0', transform: 'translate(0 -4)' }], ['path', { d: 'M13 12l-4 6h3l-1 5 5-7h-3l2-4z', fill: '#ffc531' }], ['path', { d: 'M5.5 17l-1.2 4M19 17l-1.2 4', stroke: '#5aa6ff', 'stroke-width': 2.2, 'stroke-linecap': 'round' }]],
  mouille: [['path', { d: 'M12 3c4 5 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2-6 6-11z', fill: '#5aa6ff' }]],
  brouillard: [['path', { d: 'M3 7h13M7 11h14M3 15h15M8 19h12', stroke: '#d5dedd', 'stroke-width': 2.4, 'stroke-linecap': 'round' }]],
  tempete: [['path', { d: 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5', stroke: '#e8b04b', 'stroke-width': 2.2, fill: 'none', 'stroke-linecap': 'round' }]],
  vent: [['path', { d: 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3', stroke: '#d5dedd', 'stroke-width': 2.2, fill: 'none', 'stroke-linecap': 'round' }]],
  canicule: [['circle', { cx: 12, cy: 9, r: 5, fill: '#ff8a4a' }], ['path', { d: 'M4 18q2-2 4 0t4 0 4 0 4 0M4 22q2-2 4 0t4 0 4 0 4 0', stroke: '#ff8a4a', 'stroke-width': 1.8, fill: 'none' }]],
};
export const iconeMeteo = (T, nuit = false, taille = 22) => s('svg', { viewBox: '0 0 24 24', width: taille, height: taille, 'aria-hidden': 'true', fill: 'none' }, (DESSINS[T.id === 'clair' && nuit ? 'nuit' : T.id]).map(([t, a]) => s(t, a)));
export const nomTemps = (T, nuit) => (T.id === 'clair' && nuit ? 'Nuit claire' : T.nom);

/** Couleur et force d'une case du radar. null : rien à signaler. */
export function caseRadar(m) {
  const T = tempsPrevu(m), f = Math.max(m.humide, m.voile, 0.6 * m.risque); if (f < 0.12) return null;
  const sable = m.sable > Math.max(m.humide, m.brume), brume = !sable && m.brume > m.humide; return { T, fond: sable ? '#e8b04b' : brume ? '#d5dedd' : '#4b9bff', op: 0.2 + 0.75 * Math.min(1, f) };
}
export const DECALAGES = [-3, -2, -1, 0, 1, 2, 3]; // h de part et d'autre du passage prévu
/** Prévision au point sm si l'équipe y passe à l'heure h ; null si cette heure est déjà passée. */
export const auPassage = (app, sm, hp, dh, maintenant) => (dh < 0 && hp + dh < maintenant ? null : prevision(app.route, sm, hp + dh, maintenant));

/** Phrase courte : « Pluie probable », « Temps clair ». */
export function phrase(m) { const T = tempsPrevu(m); return T.gene ? `${T.nom} ${mot('pluie', m.risque)}` : nomTemps(T, m.nuit > 0.5 || m.nuit === true); }
/** Les secteurs à venir, un par case. */
export const bandeMeteo = (L) => h('ul.bande-meteo', {}, L.map((x) => h('li', { bulle: x.aide }, h('span', {}, x.titre), iconeMeteo(x.T, x.nuit), h('span', {}, x.texte))));
