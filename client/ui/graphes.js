// Graphiques du parcours (SVG), avec lecture au survol ou au doigt.
import { ALLURES } from '/shared/model.js';
import { s, h, montrerBulle, cacherBulle, COUL_SURF } from '/util.js';
import { SURFACES, STEP } from '/shared/route.js';

const suivre = (svg, f) => {
  const m = (e) => { const r = svg.getBoundingClientRect(); f((e.clientX - r.left) / r.width, e); };
  svg.addEventListener('pointermove', m); svg.addEventListener('pointerdown', m); svg.addEventListener('pointerleave', () => { cacherBulle(); f(null); });
};

/** Profil d'altitude coloré par surface. */
export function profil(route, s0, s1, { marqueurs = [], hauteur = 150, clic, titre } = {}) {
  const n = 400, W = 800, i0 = Math.floor(s0 / STEP), i1 = Math.min(route.N - 1, Math.floor(s1 / STEP)), pas = (i1 - i0) / n, Y = [], S = []; let mn = 1e9, mx = -1e9;
  for (let k = 0; k <= n; k++) { const i = Math.round(i0 + k * pas); Y.push(route.Y[i]); S.push(route.SF[i]); mn = Math.min(mn, route.Y[i]); mx = Math.max(mx, route.Y[i]); }
  mx = Math.max(mx, mn + 60); const H = hauteur, bas = H - 24, x = (k) => (k / n) * W, y = (v) => 14 + (1 - (v - mn) / (mx - mn)) * (bas - 34);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': titre || 'Profil d’altitude' });
  svg.append(s('path', { d: Y.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join('') + `L${W} ${bas}L0 ${bas}Z`, fill: '#a9b8b6', opacity: 0.2 }), s('path', { d: Y.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(''), fill: 'none', stroke: '#a9b8b6', 'stroke-width': 1.6 }));
  for (let k = 0; k < n;) { let j = k; while (j < n && S[j] === S[k]) j++; svg.append(s('rect', { x: x(k), y: bas - 9, width: Math.max(0.5, x(j) - x(k)), height: 9, fill: COUL_SURF[S[k]] })); k = j; }
  for (const m of marqueurs) { const u = ((m.s - s0) / (s1 - s0)) * W; if (u < 0 || u > W) continue; svg.append(s('line', { x1: u, x2: u, y1: 4, y2: bas - 9, stroke: m.c || '#ffc531', 'stroke-width': m.w || 1.5, opacity: 0.9 })); if (m.txt) svg.append(s('text', { x: Math.min(W - 40, Math.max(2, u + 4)), y: 13, class: 'fort' }, m.txt)); }
  for (let k = 0; k <= 8; k++) svg.append(s('text', { x: (k / 8) * W, y: H - 7, 'text-anchor': k === 0 ? 'start' : k === 8 ? 'end' : 'middle' }, `km ${Math.round((s0 + (k / 8) * (s1 - s0)) / 1000)}`));
  const fil = s('line', { y1: 4, y2: bas, stroke: '#f3ecdc', opacity: 0 }); svg.append(fil);
  suivre(svg, (u, e) => {
    if (u === null) return fil.setAttribute('opacity', 0);
    const k = Math.max(0, Math.min(n, Math.round(u * n))); fil.setAttribute('x1', x(k)); fil.setAttribute('x2', x(k)); fil.setAttribute('opacity', 0.9);
    const sm = s0 + (k / n) * (s1 - s0), q = route.secteurs[Math.min(route.secteurs.length - 1, Math.floor(sm / route.secteurs[0].s1))];
    montrerBulle(`km ${(sm / 1000).toFixed(1).replace('.', ',')}\n${SURFACES[S[k]].nom}, altitude ${Math.round(Y[k] - mn)} m\nSecteur ${q.i + 1}, ${q.nom}`, e.clientX, e.clientY);
  });
  if (clic) { svg.style.cursor = 'pointer'; svg.addEventListener('click', (e) => { const r = svg.getBoundingClientRect(); clic(s0 + ((e.clientX - r.left) / r.width) * (s1 - s0)); }); }
  return h('div.graph', {}, svg);
}
/** Répartition des sols en camembert. Sans légende, le détail reste lisible au survol et par les lecteurs d'écran. */
export function camembert(surf, { taille = 84, legende = true } = {}) {
  const parts = surf.map((p, i) => ({ p, i })).filter((e) => e.p > 0.005).sort((a, b) => b.p - a.p), tot = parts.reduce((t, e) => t + e.p, 0), R = 50;
  const txt = ({ p, i }) => `${SURFACES[i].nom} ${p / tot < 0.01 ? '< 1' : Math.round((p / tot) * 100)} %`, titre = parts.map(txt);
  const svg = s('svg', { viewBox: '-52 -52 104 104', width: taille, height: taille, role: 'img', 'aria-label': `Types de sol : ${titre.join(', ')}` }); let a = -Math.PI / 2;
  for (const e of parts) {
    const b = a + (e.p / tot) * 2 * Math.PI, P = (t) => `${(R * Math.cos(t)).toFixed(2)} ${(R * Math.sin(t)).toFixed(2)}`, trait = { fill: COUL_SURF[e.i], stroke: 'var(--panneau)', 'stroke-width': parts.length > 1 ? (taille < 60 ? 4 : 2.5) : 0, 'stroke-linejoin': 'round' };
    svg.append(parts.length === 1 ? s('circle', { r: R, ...trait }) : s('path', { d: `M0 0L${P(a)}A${R} ${R} 0 ${b - a > Math.PI ? 1 : 0} 1 ${P(b)}Z`, ...trait })); a = b;
  }
  const el = h('div.camembert', { bulle: `Types de sol\n${titre.join('\n')}` }, svg);
  if (legende) el.append(h('ul', {}, ...parts.map((e, k) => h('li', {}, h('i', { style: `background:${COUL_SURF[e.i]}` }), titre[k]))));
  return el;
}
export function melangeSurfaces(q) { return h('span.terrain', {}, ...q.surf.map((p, i) => ({ p, i })).filter((e) => e.p > 0.07).sort((a, b) => b.p - a.p).map(({ p, i }) => h('span', {}, h('i', { style: `background:${COUL_SURF[i]}` }), `${SURFACES[i].nom} ${Math.round(p * 100)} %`))); }
/** Choix de l'allure, toujours nommée : chaque bouton porte son nom, ou un seul nom suit les crans si la place manque (style.css). */
export function boutonsAllure(val, change, off = false) {
  return h('div.allure', {}, h('div', { role: 'group', 'aria-label': 'Allure' }, ...ALLURES.map((a, k) => h(`button.al${k}`, { type: 'button', 'aria-pressed': k === val, 'aria-label': a.nom, disabled: off, bulle: `${a.nom} : ${a.desc}`, onclick: () => change(k) }, h('i', { style: `height:${4 + 3 * k}px` }), h('span', {}, a.nom)))), h('b', { 'aria-hidden': 'true' }, `Allure : ${ALLURES[val].nom.toLowerCase()}`));
}
