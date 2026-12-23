// Graphiques de stratégie et de parcours (SVG), avec lecture au survol ou au doigt.
import { s, h, montrerBulle, cacherBulle, heure, duree, pc, COUL_SURF } from '/util.js';
import { SURFACES, STEP } from '/shared/route.js';
import { ALLURES } from '/shared/model.js';

const W = 800;
const suivre = (svg, f) => {
  const m = (e) => { const r = svg.getBoundingClientRect(); f((e.clientX - r.left) / r.width, e); };
  svg.addEventListener('pointermove', m); svg.addEventListener('pointerdown', m); svg.addEventListener('pointerleave', () => { cacherBulle(); f(null); });
};

/** Quatre petits graphiques alignés sur le même axe des heures. */
export function grapheEtat(est, f, heureDepart, largeur = 760) {
  const W = largeur, g = 104, dr = 44, series = [['Carburant', (e) => e.fuel / f.res, 0.12, 'bas'], ['Usure pneus', (e) => e.usure, 0.8, 'haut'], ['Fatigue', (e) => e.fatigue, 0.75, 'haut'], ['Mécanique', (e) => e.max, 0.6, 'haut']];
  const hg = 54, H = series.length * hg + 40, t0 = est.secteurs[0]?.tDeb ?? 0, t1 = est.total, x = (t) => g + ((t - t0) / (t1 - t0)) * (W - g - dr);
  const pts = []; for (const q of est.secteurs) { pts.push([q.tDeb, q.avant, q]); pts.push([q.tFin, q.apres, q]); }
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Évolution du carburant, des pneus, de la fatigue et de la mécanique pendant la course' });
  for (const q of est.secteurs) if (q.nuit > 0.5) svg.append(s('rect', { x: x(q.tDeb), y: 0, width: x(q.tFin) - x(q.tDeb) + 0.5, height: H - 34, fill: '#7f9bff', opacity: 0.09 }));
  for (const a of est.arrets) svg.append(s('rect', { x: x(a.t), y: 0, width: Math.max(2, x(a.t + a.duree) - x(a.t)), height: H - 34, fill: '#ffc531', opacity: 0.28 }));
  series.forEach(([nom, val, seuil, sens], i) => {
    const y0 = i * hg + 8, y = (v) => y0 + (1 - v) * (hg - 14);
    svg.append(s('line', { x1: g, x2: W - dr, y1: y(0), y2: y(0), stroke: '#30434a' }), s('line', { x1: g, x2: W - dr, y1: y(seuil), y2: y(seuil), stroke: '#ff6257', 'stroke-dasharray': '2 4', opacity: 0.6 }));
    svg.append(s('text', { x: 0, y: y(0.5) + 4, class: 'fort' }, nom));
    const d = pts.map(([t, e], k) => `${k ? 'L' : 'M'}${x(t).toFixed(1)} ${y(val(e)).toFixed(1)}`).join('');
    svg.append(s('path', { d: `${d}L${x(t1)} ${y(0)}L${x(t0)} ${y(0)}Z`, fill: '#7fb2d9', opacity: 0.12 }), s('path', { d, fill: 'none', stroke: '#7fb2d9', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    svg.append(s('text', { x: W - dr + 6, y: Math.min(y(0), Math.max(y0 + 10, y(val(pts.at(-1)[1])) + 4)) }, pc(val(pts.at(-1)[1]))));
  });
  const pas = (t1 - t0) / 3600 > 14 ? 4 : (t1 - t0) / 3600 > 6 ? 2 : 1;
  for (let k = Math.ceil(heureDepart + t0 / 3600); k <= heureDepart + t1 / 3600; k++) if (k % pas === 0) svg.append(s('text', { x: x((k - heureDepart) * 3600), y: H - 14, 'text-anchor': 'middle' }, `${k % 24} h`));
  const fil = s('line', { y1: 0, y2: H - 34, stroke: '#f3ecdc', opacity: 0 }); svg.append(fil);
  suivre(svg, (u, e) => {
    if (u === null) return fil.setAttribute('opacity', 0);
    const t = t0 + ((u * W - g) / (W - g - dr)) * (t1 - t0); let k = 0; for (let i = 0; i < pts.length; i++) if (Math.abs(pts[i][0] - t) < Math.abs(pts[k][0] - t)) k = i;
    const [tt, v, q] = pts[k]; fil.setAttribute('x1', x(tt)); fil.setAttribute('x2', x(tt)); fil.setAttribute('opacity', 0.8);
    montrerBulle(`${heure(heureDepart + tt / 3600)} · secteur ${q.i + 1}\n${Math.round(v.fuel)} L  carburant\n${pc(v.usure)}  usure pneus\n${pc(v.fatigue)}  fatigue\n${pc(v.max)}  organe le plus abîmé`, e.clientX, e.clientY);
  });
  return h('div.graph', {}, svg, h('div.petit.muet', {}, 'Jaune : arrêts au bivouac. Zone bleutée : nuit. Pointillés : zone à risque.'));
}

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
export function boutonsAllure(val, change, off = false) {
  return h('div.allure', { role: 'group', 'aria-label': 'Allure' }, ...ALLURES.map((a, k) => h(`button.al${k}`, { type: 'button', 'aria-pressed': k === val, 'aria-label': a.nom, disabled: off, bulle: `${a.nom} : ${a.desc}`, onclick: () => change(k) }, String(k + 1))));
}
export { duree };
