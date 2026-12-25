// Lecture d'un secteur, partagée par Préparer / Stratégie, Parcours et le GPS du direct : mêmes heures, même météo, mêmes conseils partout.
import { h, s, COUL_SURF } from '/util.js';
import { STEP, SURFACES } from '/shared/route.js';
import { relatif } from '/shared/echelles.js';
import { niveau } from './jauges.js';
import { prevision, tempsPrevu } from '/shared/weather.js';
import { TERRAIN } from '/shared/regles.js';

/** Météo attendue au passage de l'équipe dans le secteur. */
export function previsions(app, q) {
  const hp = app.passage(q.i), m = prevision(app.route, (q.s0 + q.s1) / 2, hp, app.meta.phase === 'inscription' ? app.heureDepart() : app.heureCourse());
  return { ...m, hp, temp: Math.round(m.temp), nuit: m.nuit > 0.5, T: tempsPrevu(m) };
}
/** Traits d'un secteur, comparés à la moyenne du parcours (trois crans). */
export function traits(route, q) {
  const S = route.secteurs, moy = (f) => S.reduce((t, x) => t + f(x), 0) / S.length, L = [['Virages serrés', (x) => x.virages], ['Dangers', (x) => x.dangers + 2 * x.dangers3], ['Montées', (x) => x.deniv], ['Chemin abîmé', (x) => x.rough]], M = ['très peu', 'peu', 'moyen', 'beaucoup', 'énormément'];
  return h('div.niveaux', {}, L.map(([nom, f]) => { const n = relatif(f(q), moy(f)); return niveau(nom, n, M[n - 1], { ton: n > 4 ? 'mauvais' : n > 3 ? 'moyen' : 'neutre', aide: 'Comparé à la moyenne de ce parcours' }); }));
}
/** Vent par rapport à la route entre deux points, en mots ; vide s'il ne compte pas. */
export function ventRoute(route, m, s0, s1) {
  if (m.vent < 0.5) return ''; const i = Math.round(s0 / STEP), j = Math.min(route.N - 1, Math.round(s1 / STEP)), c = Math.cos(m.dir - Math.atan2(route.Z[j] - route.Z[i], route.X[j] - route.X[i])), fort = m.vent > 0.8 ? 'fort vent' : 'vent';
  return c < -0.5 ? `${fort} de face` : c > 0.5 ? `${fort} dans le dos` : `${fort} de côté`;
}
export const HAUT = 1500; // m : au-dessus, le moteur le sent
export const nbGues = (route, q) => route.dangers.filter((d) => d.forme === 'gue' && d.s >= q.s0 && d.s < q.s1).length;
/** Les notes du copilote : ce que le terrain et la météo provoquent, sans dire quoi faire. */
export function conseils(q, m, route) {
  const c = [], n = nbGues(route, q), v = ventRoute(route, m, q.s0, q.s1);
  if (n && m.crue > TERRAIN.haute * 0.6) c.push(`${n > 1 ? `${n} gués` : 'Un gué'} à passer : l’eau peut être ${m.crue > TERRAIN.haute ? 'haute' : 'assez haute'}. Elle monte après la pluie, puis redescend.`);
  if (v.includes('face')) c.push('Vent de face : moins de vitesse de pointe, plus d’essence.'); else if (v.includes('dos')) c.push('Vent dans le dos : la voiture file, mais la poussière des autres retombe lentement.');
  if (m.alt > HAUT) c.push('Haut plateau : l’air rare essouffle le moteur, mais la fraîcheur le ménage.');
  if (m.humide > 0.3 && q.surf[0] + q.surf[3] > 0.45) c.push('Sol meuble et humide : chaque voiture qui passe creuse les ornières.');
  if (q.surf[0] > 0.35) c.push('Sable : les pneus durs s’enfoncent, le moteur force et boit.'); if (q.surf[2] > 0.3) c.push('Roche : les flancs des pneus souffrent, les crevaisons sont fréquentes.');
  if (q.surf[5] > 0.45) c.push('Goudron : ça roule vite et la suspension respire, mais les pneus tendres fondent.'); if (q.rough > 0.45) c.push('Chemin cassant : plus on va vite, plus la suspension et le châssis prennent.');
  if (m.risquePluie > 0.35) c.push(q.surf[3] + q.surf[4] > 0.25 ? 'La terre peut tourner en boue : l’adhérence s’effondre.' : 'Sol glissant possible.');
  if (m.risqueVoile > 0.35) c.push(m.sable > m.brume ? 'Sable en suspension : on y voit mal et le moteur s’encrasse.' : 'Vue bouchée possible : le pilote découvre les dangers tard.'); if (m.temp > 33) c.push('Forte chaleur : pneus, moteur et pilote fatiguent plus vite.'); if (m.nuit) c.push('Probablement de nuit : la vitesse dépend de l’éclairage.');
  return c.length ? c : ['Secteur sans piège particulier.'];
}
export const difficulte = (n) => h('span.diff', { 'aria-label': `Difficulté ${n} sur 5` }, '●'.repeat(n) + '○'.repeat(5 - n));
export const lieuEtape = (route, k) => (k < 0 ? route.depart : k >= route.bivouacs.length ? route.arrivee : route.bivouacs[k].nom);
/** Trace la route sur une carte, colorée par sol dominant. px et pz donnent la position d'un point du tracé. */
export function tracerRoute(c, route, px, pz, larg = 4.5) {
  const N = route.N; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#0008'; c.lineWidth = larg * 2; c.beginPath(); for (let i = 0; i < N; i += 100) c.lineTo(px(i), pz(i)); c.stroke(); c.lineWidth = larg;
  for (let i = 0; i + 400 < N; i += 400) { const n = SURFACES.map(() => 0); for (let k = i; k < i + 400; k += 20) n[route.SF[k]]++; c.strokeStyle = COUL_SURF[n.indexOf(Math.max(...n))]; c.beginPath(); for (let k = i; k <= i + 400; k += 100) c.lineTo(px(k), pz(k)); c.stroke(); }
}
/** Projection de tout le parcours dans un cadre. */
export function cadrer(route, x0, y0, l, ht) {
  const N = route.N; let z0 = 1e12, z1 = -1e12; for (let i = 0; i < N; i += 200) { z0 = Math.min(z0, route.Z[i]); z1 = Math.max(z1, route.Z[i]); }
  return { px: (i) => x0 + (route.X[i] / route.X[N - 1]) * l, pz: (i) => y0 + ((route.Z[i] - z0) / (z1 - z0)) * ht, indice: (sm) => Math.max(0, Math.min(N - 1, Math.round(sm / STEP))) };
}
/** Petit dessin d'une note de roadbook. */
export const icone = (n) => {
  const g = s('svg', { viewBox: '0 0 40 36', width: 40, height: 36, 'aria-hidden': 'true' }), t = { fill: 'none', stroke: '#f3ecdc', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  if (n.type === 'virage') { const a = Math.min(n.ang, 2.7) * n.dir, r = 13, ex = 20 + Math.sin(a) * r, ey = 18 - Math.cos(a) * r; g.append(s('path', { ...t, d: `M20 34 L20 22 Q20 18 ${ex} ${ey}` }), s('circle', { cx: 20, cy: 33, r: 2.6, fill: '#ffc531' })); const b = 0.5; g.append(s('path', { ...t, 'stroke-width': 2.4, d: `M${ex - Math.sin(a - b) * 7} ${ey + Math.cos(a - b) * 7} L${ex} ${ey} L${ex - Math.sin(a + b) * 7} ${ey + Math.cos(a + b) * 7}` })); }
  else if (n.type === 'danger') g.append(...Array.from({ length: n.niveau }, (_, i) => s('text', { x: 20 + (i - (n.niveau - 1) / 2) * 10, y: 26, 'text-anchor': 'middle', style: 'font:800 24px system-ui;fill:#ffb02e' }, '!')));
  else if (n.type === 'nav') g.append(s('path', { ...t, d: 'M20 34V20L10 6M20 20L31 6' }), s('circle', { cx: 20, cy: 20, r: 3, fill: '#ffc531' }));
  else if (n.type === 'bivouac') g.append(s('path', { ...t, d: 'M6 30L20 8L34 30Z' }));
  else g.append(s('path', { ...t, 'stroke-width': 2, d: 'M4 26q8-14 16 0t16 0' }));
  return g;
};

