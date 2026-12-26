// Frise : le terrain, la météo, le plan et l'état prévu de la voiture, alignés sur les mêmes kilomètres.
import { s, h, montrerBulle, cacherBulle, heure, vers, COUL_SURF } from '/util.js';
import { SURFACES, STEP, SECTEURS_PAR_ETAPE } from '/shared/route.js';
import { ALLURES } from '/shared/model.js';
import { RISQUES } from '/shared/regles.js';
import { mot } from '/shared/echelles.js';
import { caseRadar, DECALAGES, phrase } from './meteo.js';

const NUIT = '#7f9bff', RISQUE = ['#6f8286', '#f3ecdc', '#ffc531', '#ff6257'];
const COURBES = [['Carburant', (e, f) => e.fuel / f.res, 0.12, 'carburant'], ['Usure pneus', (e) => e.usure, 0.8, 'usure'], ['Fatigue', (e) => e.fatigue, 0.75, 'fatigue'], ['Mécanique', (e) => e.max, 0.6, 'degats']];

/** o : route, est (ou null), plan, f (fiche), meteo (une prévision par secteur), radar(m, heures de décalage) → prévision ou null, depart (heure), etape choisie, ici (secteur actuel ou -1), pos (m ou null), largeur (px), choisir(secteur). */
export function frise({ route, est, plan, f, meteo, radar, depart, etape, ici, pos, largeur, choisir, legende }) {
  const S = route.secteurs, n = S.length, etroit = largeur < 640, g = etroit ? 68 : 92, dr = etroit ? 4 : 78, W = largeur, x = (sm) => g + (sm / route.total) * (W - g - dr), l = x(S[0].s1) - g, E = new Map((est?.secteurs ?? []).map((q) => [q.i, q]));
  const Y = { tete: 0, relief: 26, sol: 84, pluie: 101, allure: 160, risque: 188, courbes: 214 }, hc = 38, bas = Y.courbes + COURBES.length * hc, H = bas + 32;
  const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Terrain, météo, allure, risque et état prévu de la voiture tout au long du parcours. Le détail est écrit dans les étapes ci-dessous.' });
  const rect = (a) => svg.append(s('rect', a)), txt = (t, a) => svg.append(s('text', a, t)), nom = (t, y) => txt(etroit ? t.split(' ')[0] : t, { x: 0, y, class: 'fort' });

  // Fond : nuit, étape choisie, arrêts
  for (const q of S) if (meteo[q.i].nuit) rect({ x: x(q.s0), y: Y.relief, width: l + 0.5, height: bas - Y.relief, fill: NUIT, opacity: 0.12 });
  rect({ x: x(S[etape * SECTEURS_PAR_ETAPE].s0), y: 1, width: l * SECTEURS_PAR_ETAPE, height: bas, fill: '#f3ecdc', 'fill-opacity': 0.07, stroke: '#ffc531', 'stroke-width': 1.5, rx: 4 });
  for (let k = 0; k <= route.bivouacs.length; k++) txt(etroit ? String(k + 1) : `Étape ${k + 1}`, { x: x(S[k * SECTEURS_PAR_ETAPE].s0) + (l * SECTEURS_PAR_ETAPE) / 2, y: 17, 'text-anchor': 'middle', class: k === etape ? 'fort' : '' });

  // Relief et sols
  const pts = Math.round(W - g - dr), A = [], C = []; let mn = 1e9, mx = -1e9; for (let k = 0; k <= pts; k++) { const i = Math.min(route.N - 1, Math.round(((k / pts) * route.total) / STEP)); A.push(route.Y[i]); C.push(route.SF[i]); mn = Math.min(mn, route.Y[i]); mx = Math.max(mx, route.Y[i]); }
  const ya = (v) => Y.sol - 2 - ((v - mn) / (mx - mn)) * (Y.sol - Y.relief - 6), trait = A.map((v, k) => `${k ? 'L' : 'M'}${g + k} ${ya(v).toFixed(1)}`).join('');
  svg.append(s('path', { d: `${trait}L${g + pts} ${Y.sol}L${g} ${Y.sol}Z`, fill: '#a9b8b6', opacity: 0.28 }), s('path', { d: trait, fill: 'none', stroke: '#a9b8b6', 'stroke-width': 1.4 })); nom('Relief', Y.relief + 34);
  for (let k = 0; k < pts;) { let j = k; while (j < pts && C[j] === C[k]) j++; rect({ x: g + k, y: Y.sol, width: j - k, height: 11, fill: COUL_SURF[C[k]] }); k = j; } nom('Sol', Y.sol + 10);

  // Pluie, allure, risque
  // Radar : au milieu, le temps au passage prévu ; au-dessus en passant plus tôt, au-dessous plus tard
  const hr = 7, pas = Math.max(4, l / 3), mil = Y.pluie + 3 * hr;
  for (let a = g; a < W - dr - 1; a += pas) { const sm = ((a + pas / 2 - g) / (W - g - dr)) * route.total; DECALAGES.forEach((dh, k) => { const m = radar(sm, dh), c = m && caseRadar(m); if (c) rect({ x: a, y: Y.pluie + k * hr, width: Math.min(pas, W - dr - a) + 0.4, height: hr + 0.4, fill: c.fond, opacity: c.op.toFixed(2) }); }); }
  rect({ x: g, y: mil, width: W - g - dr, height: hr, fill: 'none', stroke: '#f3ecdc', 'stroke-width': 1.2, rx: 2 }); if (!etroit) { txt('plus tôt', { x: W - dr + 6, y: Y.pluie + 10 }); txt('au passage', { x: W - dr + 6, y: mil + 8 }); txt('plus tard', { x: W - dr + 6, y: Y.pluie + 7 * hr }); }
  nom('Météo', mil + 8); nom('Allure', Y.allure + 16); nom('Risque', Y.risque + 14);
  for (const q of S) {
    const a = x(q.s0), al = plan.secteurs[q.i].al, r = E.get(q.i)?.risque;
    svg.append(s('g', { class: `al${al}` }, s('rect', { x: a + 1, y: Y.allure, width: l - 2, height: 22, rx: 3, fill: '#30434a', opacity: 0.35 }), s('rect', { x: a + 1, y: Y.allure + 18 - 4.5 * al, width: l - 2, height: 4 + 4.5 * al, rx: 2, style: 'fill:var(--c)' })));
    if (r !== undefined) for (let k = 0; k < RISQUES.length; k++) rect({ x: a + 2, y: Y.risque + 14 - k * 4.5, width: l - 4, height: 3, rx: 1, fill: k <= r ? RISQUE[r] : '#30434a' });
  }

  // État prévu
  const P = []; for (const q of est?.secteurs ?? []) P.push([Math.max(S[q.i].s0, pos ?? 0), q.avant], [S[q.i].s1, q.apres]);
  COURBES.forEach(([t, val, seuil, ech], i) => {
    const y0 = Y.courbes + i * hc + 5, y = (v) => y0 + (1 - Math.min(1, v)) * (hc - 9), trace = P.map(([sm, e], k) => `${k ? 'L' : 'M'}${x(sm).toFixed(1)} ${y(val(e, f)).toFixed(1)}`).join('');
    svg.append(s('line', { x1: g, x2: W - dr, y1: y(0), y2: y(0), stroke: '#30434a' }), s('line', { x1: g, x2: W - dr, y1: y(seuil), y2: y(seuil), stroke: '#ff6257', 'stroke-dasharray': '2 4', opacity: 0.7 })); nom(t, y(0.4) + 3);
    if (!P.length) return; const fin = val(P.at(-1)[1], f);
    svg.append(s('path', { d: `${trace}L${x(P.at(-1)[0])} ${y(0)}L${x(P[0][0])} ${y(0)}Z`, fill: '#7fb2d9', opacity: 0.14 }), s('path', { d: trace, fill: 'none', stroke: '#7fb2d9', 'stroke-width': 2, 'stroke-linejoin': 'round' })); if (!etroit) txt(mot(ech, fin), { x: W - dr + 6, y: Math.max(y0 + 10, y(fin)) });
  });

  // Bivouacs : trait plein si l'équipage s'arrête
  for (const b of route.bivouacs) {
    const a = est?.arrets.find((q) => q.b === b.i); svg.append(s('line', { x1: x(b.s), x2: x(b.s), y1: Y.relief, y2: bas, stroke: '#ffc531', 'stroke-width': a ? 2.5 : 1, 'stroke-dasharray': a ? undefined : '2 5', opacity: a ? 0.9 : 0.6 }));
    if (!etroit || b.i % 2) txt(vers(depart + (a ? a.t / 3600 : 0) + (a ? 0 : meteo[b.secteur].hp - depart)), { x: x(b.s), y: bas + 15, 'text-anchor': 'middle' });
  }
  nom('Passage', bas + 15); txt(`départ ${heure(depart)}`, { x: g, y: bas + 29 }); if (est) txt(`arrivée vers ${vers(depart + est.total / 3600)}`, { x: W - 2, y: bas + 29, 'text-anchor': 'end' });

  if (pos !== null) { if (ici > 0) rect({ x: g, y: Y.relief, width: x(pos) - g, height: bas - Y.relief, fill: '#162226', opacity: 0.62 }); svg.append(s('path', { d: `M${x(pos)} ${Y.relief + 2}l-6 -9h12z`, fill: '#f3ecdc', stroke: '#162226' }), s('line', { x1: x(pos), x2: x(pos), y1: Y.relief, y2: bas, stroke: '#f3ecdc', 'stroke-width': 1.5 })); }

  // Lecture au survol, choix au clic
  const vise = s('rect', { y: Y.relief, width: l, height: bas - Y.relief, fill: '#f3ecdc', opacity: 0 }); svg.append(vise);
  const quel = (e) => { const r = svg.getBoundingClientRect(), u = (e.clientX - r.left) * (W / r.width); return u < g ? null : Math.max(0, Math.min(n - 1, Math.floor((u - g) / l))); };
  svg.addEventListener('pointermove', (e) => {
    const i = quel(e); if (i === null) { vise.setAttribute('opacity', 0); return cacherBulle(); } vise.setAttribute('x', x(S[i].s0)); vise.setAttribute('opacity', 0.1);
    const q = S[i], m = meteo[i], p = E.get(i), a = est?.arrets.find((z) => route.bivouacs[z.b].secteur === i), sol = q.surf.map((v, k) => [v, SURFACES[k].nom]).sort((u, v) => v[0] - u[0])[0];
    montrerBulle([`${i + 1}. ${q.nom}, vers ${vers(m.hp)}${m.nuit ? ' (nuit)' : ''}`, `Surtout ${sol[1].toLowerCase()}, difficulté ${q.difficulte}/5`, `${phrase(m)}, prévision ${mot('confiance', m.confiance)}`, `Allure ${ALLURES[plan.secteurs[i].al].nom.toLowerCase()}${p ? `, risque ${RISQUES[p.risque].nom}` : ''}`,
      p && `En sortie : carburant ${mot('carburant', p.apres.fuel / f.res)}, pneus ${mot('usure', p.apres.usure)}, pilote ${mot('fatigue', p.apres.fatigue)}`, a && `Arrêt au bivouac ${route.bivouacs[a.b].nom} avant ce secteur`].filter(Boolean).join('\n'), e.clientX, e.clientY);
  });
  svg.addEventListener('pointerleave', () => { cacherBulle(); vise.setAttribute('opacity', 0); }); svg.addEventListener('click', (e) => { const i = quel(e); if (i !== null) { cacherBulle(); choisir(i); } });
  const sols = SURFACES.map((_, k) => k).filter((k) => S.some((q) => q.surf[k] > 0.03));
  return h('div', {}, svg, h('details.cle', { open: legende?.ouverte, ontoggle: (e) => { if (legende) legende.ouverte = e.target.open; } }, h('summary.petit.muet', {}, 'Légende'), h('div.legende.petit.muet', {}, ...sols.map((k) => h('span', {}, h('i', { style: `background:${COUL_SURF[k]}` }), SURFACES[k].nom)), h('span', {}, h('i', { style: 'background:#4b9bff' }), 'Pluie, sol mouillé'), h('span', {}, h('i', { style: 'background:#d5dedd' }), 'Brouillard'), h('span', {}, h('i', { style: 'background:#e8b04b' }), 'Vent de sable'), h('span', {}, h('i', { style: `background:${NUIT};opacity:.5` }), 'Nuit'), h('span', {}, ALLURES.map((a, k) => h(`i.al${k}`, { style: `background:var(--c);height:${5 + 2 * k}px;margin-right:2px` })), ` Allure, de ${ALLURES[0].nom.toLowerCase()} à ${ALLURES.at(-1).nom.toLowerCase()}`), h('span', {}, h('i.trait'), 'Arrêt au bivouac'), h('span', {}, h('i.seuil'), 'Zone à risque'))));
}
