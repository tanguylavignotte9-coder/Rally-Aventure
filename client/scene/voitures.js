// Modèles des voitures, générés par le code. L'avant est vers +x, la droite vers +z.
// Carrosserie : sections transversales balayées le long de x, avec de vrais passages de roue.
import * as T from 'three';
import { eclairer } from './eclairage.js';
import { fusion, M4, box, cyl, boule, tube } from './formes.js';
import { clamp, lerp, smooth } from '/shared/rng.js';

// Mesures en mètres. haut : ligne de capot et de ceinture ; larg : demi-largeur ; roues : [x arrière, x avant, rayon, demi-voie]
// cab : [x, y] base arrière, toit arrière, toit avant, base avant ; cabL : demi-largeur à la ceinture puis au toit
const F = {
  atlas: { haut: [[-2.12, 1.08], [-1.95, 1.24], [-1.3, 1.31], [0.62, 1.27], [1.3, 1.19], [1.85, 1.06], [2.12, 0.88]], larg: [[-2.12, 0.9], [-1.4, 1.03], [-0.6, 0.93], [0.5, 0.93], [1.4, 1.03], [1.9, 0.95], [2.12, 0.8]], bas: 0.46, arche: 0.57, roues: [-1.4, 1.4, 0.44, 0.88], cab: [[-1.78, 1.27], [-1.35, 1.84], [-0.12, 1.9], [0.8, 1.24]], cabL: [0.83, 0.66], prise: 'toit' },
  harmattan: { haut: [[-2.38, 1.24], [-2.2, 1.33], [-0.95, 1.35], [0.8, 1.38], [1.5, 1.34], [2.1, 1.26], [2.36, 1.08]], larg: [[-2.38, 0.94], [-1.52, 1.08], [-0.7, 0.98], [0.6, 0.98], [1.5, 1.08], [2.1, 1.02], [2.36, 0.92]], bas: 0.5, arche: 0.61, roues: [-1.52, 1.5, 0.47, 0.92], cab: [[-0.98, 1.34], [-0.78, 1.95], [0.1, 1.99], [0.92, 1.36]], cabL: [0.87, 0.71], benne: true, prise: 'capot' },
  sirocco: { haut: [[-2.05, 1.1], [-1.85, 1.3], [-1.1, 1.4], [-0.5, 1.24], [0.9, 1.04], [1.6, 0.92], [2.15, 0.72]], larg: [[-2.05, 0.86], [-1.45, 1.06], [-0.6, 0.8], [0.6, 0.76], [1.48, 1.04], [1.9, 0.92], [2.15, 0.72]], bas: 0.44, arche: 0.6, roues: [-1.45, 1.48, 0.47, 0.92], cab: [[-1.25, 1.34], [-0.72, 1.76], [0.02, 1.8], [1.0, 1.02]], cabL: [0.72, 0.56], tubes: true, prise: 'dos' },
  fennec: { haut: [[-1.55, 0.98], [-1.35, 1.1], [-0.7, 1.06], [0.5, 1.0], [0.95, 0.99], [1.4, 0.88], [1.68, 0.7]], larg: [[-1.55, 0.5], [-1.1, 0.58], [-0.6, 0.72], [0.4, 0.72], [0.9, 0.58], [1.3, 0.54], [1.68, 0.42]], bas: 0.38, arche: 0, roues: [-1.16, 1.18, 0.4, 0.76], cab: [[-1.2, 1.06], [-0.92, 1.72], [0.08, 1.76], [0.82, 0.98]], cabL: [0.68, 0.6], tubes: true, ouvert: true },
};
/** Courbe lisse et sans dépassement passant par des points [x, y] triés. */
function courbe(P) {
  const n = P.length, d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => { let i = 0; while (i < n - 2 && x > P[i + 1][0]) i++; const h = P[i + 1][0] - P[i][0], t = clamp((x - P[i][0]) / h, 0, 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * P[i + 1][1] + (t3 - t2) * h * m[i + 1]; };
}
// Planche de peinture : flanc droit, flanc gauche, dessus. Coordonnées en mètres → texture.
const V = { x0: -2.55, l: 5.1, y0: 0.3, hy: 1.8, hz: 1.2 };
const uvDe = (zone, x, y, z) => { const u = (x - V.x0) / V.l; return zone === 2 ? [u, 0.02 + (0.32 * (z + V.hz)) / (2 * V.hz)] : [zone === 0 ? u : 1 - u, (zone === 0 ? 0.68 : 0.36) + 0.3 * clamp((y - V.y0) / V.hy, 0, 1)]; };
/** Projette la peinture sur une géométrie quelconque, face par face. */
function peindre(g0, mat) {
  const g = g0.index ? g0.toNonIndexed() : g0.clone(); if (!g.attributes.normal) g.computeVertexNormals(); if (mat) g.applyMatrix4(mat);
  const p = g.attributes.position, n = g.attributes.normal, U = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) { let ny = 0, nz = 0; for (let k = 0; k < 3; k++) { ny += n.getY(i + k); nz += n.getZ(i + k); } const z = Math.abs(ny) > Math.abs(nz) * 0.9 ? 2 : nz > 0 ? 0 : 1; for (let k = 0; k < 3; k++) U.set(uvDe(z, p.getX(i + k), p.getY(i + k), p.getZ(i + k)), (i + k) * 2); }
  g.setAttribute('uv', new T.BufferAttribute(U, 2)); return g;
}
function carrosserie(f) {
  const H = courbe(f.haut), W = courbe(f.larg), [xr, xv, r] = f.roues, R = f.arche, a = f.haut[0][0], b = f.haut.at(-1)[0], X = new Set();
  for (let x = a; x < b; x += 0.055) X.add(+x.toFixed(3)); X.add(b); if (R) for (const c of [xr, xv]) for (let k = 0; k <= 14; k++) X.add(+(c + R * Math.cos((Math.PI * k) / 14)).toFixed(3)); const xs = [...X].filter((x) => x >= a && x <= b).sort((p, q) => p - q).filter((x, i, l) => !i || x - l[i - 1] > 0.004);
  const passage = (x) => { let y = f.bas; if (R) for (const c of [xr, xv]) { const d = Math.abs(x - c); if (d < R) y = Math.max(y, r + Math.sqrt(R * R - d * d)); } const bout = Math.max(smooth(b - 0.42, b, x), smooth(a + 0.38, a, x)); return Math.max(y, f.bas + 0.17 * bout); };
  // Épaules relevées au-dessus des roues quand le capot est plus bas que l'aile
  const aile = (x) => { if (!R) return 0; let h = 0; for (const c of [xr, xv]) h = Math.max(h, Math.max(0, r + R + 0.1 - (H(c) - 0.08)) * smooth(R * 1.75, R * 0.55, Math.abs(x - c))); return h; };
  const M = 15, pts = xs.map((x) => {
    const yt = H(x), w = W(x), e = aile(x), yb = passage(x), s = Math.max(yt - 0.13 + e, yb + 0.03), demi = [[0, yt + 0.035], [0.45 * w, yt + 0.025], [0.74 * w, yt + e * 0.55], [0.9 * w, yt - 0.02 + e], [0.975 * w, lerp(yt, s + 0.13, 0.7) - 0.055], [w, s], [w * 0.985, lerp(s, yb, 0.5)], [w * 0.955, yb]];
    return [...demi.slice(1).reverse().map(([z, y]) => [x, y, -z]), ...demi.map(([z, y]) => [x, y, z])];
  });
  const P = pts.flat(2), I = []; for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < M - 1; j++) { const q = i * M + j; I.push(q, q + 1, q + M, q + 1, q + M + 1, q + M); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const nI = g.toNonIndexed(), U = [], p = nI.attributes.position; for (let i = 0; i < p.count; i++) { const j = Math.floor(i / 6) % (M - 1), zone = j < 3 ? 1 : j > 10 ? 0 : 2; U.push(...uvDe(zone, p.getX(i), p.getY(i), p.getZ(i))); } nI.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  // Faces avant et arrière
  const bout = (l, s) => { const q = []; for (let j = 0; j < 7; j++) { const A = l[j], B = l[j + 1], A2 = l[M - 1 - j], B2 = l[M - 2 - j], t = [A, B, B2, A, B2, A2]; q.push(...(s < 0 ? t : t.reverse()).flat()); } const e = new T.BufferGeometry(); e.setAttribute('position', new T.Float32BufferAttribute(q, 3)); e.computeVertexNormals(); return peindre(e); };
  return { liste: [nI, bout(pts[0], -1), bout(pts.at(-1), 1)], H, W, a, b, passage };
}
/** Panneau bombé entre quatre coins. */
function panneau(A, B, D, E, bombe = 0, n = 5, m = 4) { // A→B bas, E→D haut
  const v = (p) => new T.Vector3(...p), a = v(A), b = v(B), d = v(D), e = v(E), no = b.clone().sub(a).cross(e.clone().sub(a)).normalize(), P = [], I = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const u = i / n, w = j / m, q = a.clone().lerp(b, u).lerp(e.clone().lerp(d, u), w).addScaledVector(no, bombe * 4 * u * (1 - u)); P.push(q.x, q.y, q.z); if (i < n && j < m) { const k = j * (n + 1) + i; I.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
function pneu(r, fin) {
  const k = fin ? 28 : 16, l = 0.145, p = [[r * 0.6, -l * 0.8], [r * 0.7, -l * 0.98], [r * 0.86, -l], [r * 0.955, -l * 0.9], [r * 0.975, -l * 0.5], [r * 0.975, l * 0.5], [r * 0.955, l * 0.9], [r * 0.86, l], [r * 0.7, l * 0.98], [r * 0.6, l * 0.8]].map((q) => new T.Vector2(...q)), out = [[new T.LatheGeometry(p, k).rotateX(Math.PI / 2), '#1a1b1c']], n = fin ? 26 : 14;
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832; for (const s of fin ? [-1, 1] : [0]) out.push([box(0.052, 0.06, s ? 0.135 : 0.27), i % 2 ? '#141516' : '#202122', new T.Matrix4().makeRotationZ(a + (s > 0 ? 0.12 : 0)).multiply(M4(0, r * 0.985, s * 0.075, 0, s * 0.35, 0))]); }
  return out;
}
function roue(r, fin) {
  const out = pneu(r, fin), R = r * 0.62, jante = '#c4c8c9', sombre = '#2b2f31'; out.push([new T.LatheGeometry([[R, -0.135], [R * 1.02, -0.12], [R * 0.9, -0.1], [R * 0.86, 0], [R * 0.9, 0.1], [R * 1.02, 0.12], [R, 0.135]].map((q) => new T.Vector2(...q)), fin ? 24 : 14).rotateX(Math.PI / 2), jante], [cyl(R * 0.86, R * 0.86, 0.02, 18), '#17191a', M4(0, 0, 0, Math.PI / 2)]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; out.push([box(R * 0.72, R * 0.17, 0.028), jante, new T.Matrix4().makeRotationZ(a).multiply(M4(R * 0.52, 0, s * 0.082, 0, s * 0.12, 0))]); }
    out.push([cyl(R * 0.27, R * 0.3, 0.05, 12), sombre, M4(0, 0, s * 0.09, Math.PI / 2)], [cyl(R * 0.12, R * 0.12, 0.07, 6), '#d8a02a', M4(0, 0, s * 0.1, Math.PI / 2)]);
    if (fin) for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; out.push([cyl(0.011, 0.011, 0.012, 5), sombre, M4(Math.cos(a) * R * 0.965, Math.sin(a) * R * 0.965, s * 0.125, Math.PI / 2)]); }
  }
  return fusion(out);
}

const cache = {};
function pieces(type, mobile) {
  const cle = type + (mobile ? 'm' : ''); if (cache[cle]) return cache[cle];
  const f = F[type], [xr, xv, r, vo] = f.roues, K = carrosserie(f), { H, W, a, b } = K, noir = '#17191a', gris = '#4a4f52', alu = '#a3a9ab', blanc = '#e9e6dd', pein = K.liste.map((g) => [g, '#fff']), fixe = [], detail = [], verre = [], phares = [], feux = [], P = (g, m) => pein.push([peindre(g, m), '#fff']);
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = f.cab, [lb, lt] = f.cabL, S = [-1, 1], ym = (y1 + y2) / 2;

  // Cellule : montants, toit, vitrages, habitacle visible à travers les vitres
  const xb = lerp(x0, x3, 0.47), xh = lerp(x1, x2, 0.42), yb = H(xb) - 0.01;
  for (const s of S) {
    const mont = (p, q, e) => (f.ouvert ? fixe.push([tube(p, q, 0.032, 8), noir]) : P(tube(p, q, e, 8))); mont([x0, y0, s * lb], [x1, y1, s * lt], 0.055); mont([x3, y3 - 0.02, s * lb], [x2, y2, s * lt], 0.045); mont([xb, yb, s * lb], [xh, lerp(y1, y2, 0.42), s * lt], f.ouvert ? 0 : 0.04); mont([x1, y1, s * lt], [x2, y2, s * lt], 0.045);
    if (f.ouvert) { for (let k = 0; k < 5; k++) detail.push([tube([lerp(xb, x3, k / 5) + 0.05, lerp(yb, 1.0, k / 5), s * lb], [lerp(xh, x2, k / 5) + 0.05, ym - 0.12, s * lt], 0.007, 4), '#c9372a']); detail.push([tube([xb, yb + 0.35, s * lb * 0.98], [x3 - 0.38, yb + 0.28, s * lb], 0.022, 6), noir]); }
    else for (const [p, q, u, v] of [[[x0 + 0.1, y0 + 0.02], [xb - 0.03, yb + 0.02], [xh - 0.03, ym - 0.02], [x1 + 0.03, y1 - 0.02]], [[xb + 0.03, yb + 0.02], [x3 - 0.1, y3 + 0.02], [x2 - 0.01, y2 - 0.03], [xh + 0.03, ym - 0.02]]]) { const c = [[...p, s * lb], [...q, s * lb], [...u, s * lt], [...v, s * lt]]; verre.push([s > 0 ? panneau(...c, 0.015) : panneau(c[1], c[0], c[3], c[2], 0.015), '#fff']); }
  }
  verre.push([panneau([x3 - 0.02, y3, lb - 0.03], [x3 - 0.02, y3, -lb + 0.03], [x2 + 0.02, y2 - 0.02, -lt + 0.03], [x2 + 0.02, y2 - 0.02, lt - 0.03], 0.05, 8), '#fff']); if (!f.ouvert) verre.push([panneau([x0 + 0.02, y0, -lb + 0.05], [x0 + 0.02, y0, lb - 0.05], [x1, y1 - 0.02, lt - 0.05], [x1, y1 - 0.02, -lt + 0.05], 0.02), '#fff']);
  P(panneau([x1 - 0.05, y1 + 0.035, lt + 0.02], [x2 + 0.06, y2 + 0.035, lt + 0.02], [x2 + 0.06, y2 + 0.035, -lt - 0.02], [x1 - 0.05, y1 + 0.035, -lt - 0.02], 0.02, 6, 6)); P(box(x2 - x1 + 0.1, 0.05, 2 * lt + 0.03), M4((x1 + x2) / 2, ym + 0.008, 0, 0, 0, Math.atan2(y2 - y1, x2 - x1)));
  const yp = H((x1 + x2) / 2 + 0.2); fixe.push([box(x3 - x0 - 0.5, 0.05, lb * 1.8), '#0e1112', M4((x0 + x3) / 2, yp + 0.02, 0)], [box(0.22, 0.2, lb * 1.7), '#1b1f21', M4(x3 - 0.32, H(x3 - 0.32) + 0.08, 0)]);
  for (const s of S) { const xs = lerp(x1, x2, 0.38), z = s * lb * 0.45; fixe.push([box(0.14, 0.62, 0.42), s > 0 ? '#2c3134' : '#30363a', M4(xs - 0.2, yp + 0.24, z, 0, 0, 0.18)], [boule(0.2, 9, 7), '#39474f', M4(xs - 0.02, yp + 0.1, z, 0, 0, 0, 0.85, 1.05, 1)], [boule(0.155, 12, 9), s > 0 ? '#e8e4da' : '#ff5a1f', M4(xs + 0.04, yp + 0.4, z, 0, 0, 0, 1.1, 1.02, 0.95)], [box(0.07, 0.085, 0.21), '#0d1113', M4(xs + 0.18, yp + 0.41, z)], [tube([xs + 0.08, yp + 0.2, z + 0.13], [xs + 0.4, yp + 0.14, z + 0.08], 0.045, 6), '#39474f'], [tube([xs + 0.08, yp + 0.2, z - 0.13], [xs + 0.4, yp + 0.14, z - 0.08], 0.045, 6), '#39474f']); }
  detail.push([new T.TorusGeometry(0.15, 0.018, 6, 16), noir, M4(lerp(x1, x2, 0.38) + 0.43, yp + 0.16, -lb * 0.45, 0, Math.PI / 2 - 0.35)], [box(0.05, 0.14, 0.24), '#3b7a92', M4(x3 - 0.42, H(x3 - 0.4) + 0.2, lb * 0.45, 0, 0, 0.3)], [tube([x1 + 0.12, yp, -lt + 0.06], [x1 + 0.12, ym - 0.04, -lt + 0.06], 0.022), '#d5d8d9'], [tube([x1 + 0.12, yp, lt - 0.06], [x1 + 0.12, ym - 0.04, lt - 0.06], 0.022), '#d5d8d9'], [tube([x1 + 0.12, yp + 0.05, -lt + 0.06], [x1 + 0.12, ym - 0.06, lt - 0.06], 0.02), '#d5d8d9']);

  // Dessous : coque sombre, ski, trains roulants
  fixe.push([box(xv - xr - 2 * (f.arche || r) - 0.02, 0.4, W(0) * 1.8), '#101314', M4((xr + xv) / 2, f.bas + 0.2, 0)], [box(b - a - 0.5, 0.42, (vo - 0.2) * 1.55), '#101314', M4((a + b) / 2, 0.66, 0)], [box(0.85, 0.035, vo * 1.15), alu, M4(b - 0.4, 0.45, 0, 0, 0, 0.42)], [box(xv - xr, 0.04, vo * 1.05), gris, M4((xr + xv) / 2, 0.4, 0)]);
  if (f.arche) for (const x of [xr, xv]) { const d = f.arche + 0.004; for (const s of S) { fixe.push([new T.CylinderGeometry(d, d, 0.34, 18, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), '#0d0f10', M4(x, r, s * (vo - 0.02))]); const lev = new T.TorusGeometry(f.arche + 0.012, 0.03, 6, 20, Math.PI); fixe.push([lev, '#1d2021', M4(x, r, s * (W(x) * 0.965 + 0.005), 0, 0, 0, 1, 1, 1.5)]); } }
  else for (const x of [xr, xv]) for (const s of S) { const n = 10, z0 = vo - 0.2, z1 = vo + 0.18; for (let i = 0; i < n; i++) { const t0 = Math.PI * (0.1 + (0.78 * i) / n), t1 = Math.PI * (0.1 + (0.78 * (i + 1)) / n), q = r + 0.15, p = (t, z) => [x + Math.cos(t) * q, r + 0.03 + Math.sin(t) * q, s * z]; P(panneau(...(s > 0 ? [p(t0, z1), p(t0, z0), p(t1, z0), p(t1, z1)] : [p(t0, z0), p(t0, z1), p(t1, z1), p(t1, z0)]), 0, 1, 1)); P(panneau(...(s > 0 ? [p(t0, z0), p(t0, z1), p(t1, z1), p(t1, z0)] : [p(t0, z1), p(t0, z0), p(t1, z0), p(t1, z1)]), 0, 1, 1)); } fixe.push([tube([x, r + 0.5, s * z0], [x, 0.85, s * 0.45], 0.025), noir]); }
  for (const x of [xr, xv]) for (const s of S) { fixe.push([tube([x - 0.24, r + 0.06, s * 0.3], [x, r - 0.04, s * (vo - 0.13)], 0.03), alu], [tube([x + 0.24, r + 0.06, s * 0.3], [x, r - 0.04, s * (vo - 0.13)], 0.03), alu], [tube([x + 0.03, r, s * (vo - 0.2)], [x + 0.08, r + 0.62, s * (vo - 0.42)], 0.052, 8), '#d9a326'], [cyl(r * 0.36, r * 0.36, 0.03, 16), '#8d9395', M4(x, r, s * (vo - 0.13), Math.PI / 2)], [box(0.025, 0.36, 0.3), '#23201f', M4(x - (f.arche || r + 0.1) - 0.03, 0.4, s * vo, 0, 0, -0.14)]);
    const h = new T.TorusGeometry(0.075, 0.012, 5, 10); for (let k = 0; k < (mobile ? 0 : 6); k++) detail.push([h, '#d8351b', M4(x + 0.045 + k * 0.004, r + 0.22 + k * 0.05, s * (vo - 0.27 - k * 0.018), Math.PI / 2, 0, 0)]); }
  // Bas de caisse et marchepied
  for (const s of S) fixe.push([box(xv - xr - 2 * (f.arche || r + 0.1) - 0.06, 0.1, 0.1), noir, M4((xr + xv) / 2, f.bas, s * W(0) * 0.95)]);

  // Avant : bouclier, calandre, phares, crochets
  const yn = H(b), wn = W(b); fixe.push([box(0.14, 0.2, wn * 1.7), '#1d2021', M4(b + 0.02, f.bas + 0.24, 0)], [box(0.05, 0.15, wn * 1.05), '#0b0d0e', M4(b + 0.015, yn - 0.13, 0)]); for (let k = 0; k < 4; k++) detail.push([box(0.02, 0.012, wn * 1.05), gris, M4(b + 0.045, yn - 0.18 + k * 0.034, 0)]);
  if (f.tubes) { fixe.push([tube([b + 0.1, f.bas + 0.16, -wn * 0.7], [b + 0.1, f.bas + 0.16, wn * 0.7], 0.03, 8), blanc], [tube([b + 0.06, yn + 0.02, -wn * 0.45], [b + 0.06, yn + 0.02, wn * 0.45], 0.026, 8), blanc]); for (const s of S) fixe.push([tube([b + 0.1, f.bas + 0.16, s * wn * 0.7], [b + 0.06, yn + 0.02, s * wn * 0.45], 0.026, 8), blanc]); }
  for (const s of S) { const zp = s * Math.min(wn * 0.8, wn - 0.12), xp = b - 0.02, yo = yn - 0.12; fixe.push([box(0.1, 0.2, 0.34), '#0f1213', M4(xp, yo, zp, 0, -s * 0.22)]); phares.push([box(0.05, 0.035, 0.3), '#fff', M4(xp + 0.045, yo + 0.07, zp, 0, -s * 0.22)], [cyl(0.062, 0.062, 0.04, 14), '#fff', M4(xp + 0.05, yo - 0.025, zp - s * 0.075, 0, 0, Math.PI / 2)], [cyl(0.062, 0.062, 0.04, 14), '#fff', M4(xp + 0.05, yo - 0.025, zp + s * 0.075, 0, 0, Math.PI / 2)]); detail.push([new T.TorusGeometry(0.05, 0.014, 6, 12), '#d8351b', M4(b + 0.1, f.bas + 0.16, s * wn * 0.42, 0, Math.PI / 2)]); }

  // Arrière : bouclier, feux, échappement, roues de secours
  const wa = W(a), ya = H(a); fixe.push([box(0.12, 0.2, wa * 1.75), '#1d2021', M4(a - 0.01, f.bas + 0.26, 0)], [box(0.03, ya - f.bas - 0.52, wa * 1.2), '#0f1213', M4(a - 0.008, (ya + f.bas) / 2 + 0.12, 0)]); for (const s of S) { feux.push([box(0.045, 0.2, 0.09), '#fff', M4(a - 0.015, ya - 0.17, s * wa * 0.86)], [box(0.045, 0.05, 0.2), '#fff', M4(a - 0.015, ya - 0.09, s * wa * 0.76)]); detail.push([new T.TorusGeometry(0.05, 0.014, 6, 12), '#d8351b', M4(a - 0.08, f.bas + 0.2, s * wa * 0.5, 0, Math.PI / 2)]); } feux.push([box(0.04, 0.05, 0.34), '#fff', M4(x1 - 0.1, y1 - 0.005, 0)]);
  fixe.push([tube([a + 0.4, f.bas + 0.12, wa * 0.42], [a - 0.1, f.bas + 0.12, wa * 0.42], 0.05, 10), '#83898b'], [cyl(0.04, 0.04, 0.02, 10), '#0a0a0a', M4(a - 0.11, f.bas + 0.12, wa * 0.42, 0, 0, Math.PI / 2)]);
  const secours = (m) => { for (const [g, c, q] of pneu(r * 0.98, false)) fixe.push([g, c, q ? m.clone().multiply(q) : m]); fixe.push([cyl(r * 0.6, r * 0.6, 0.14, 14), '#b9bdbe', m.clone().multiply(M4(0, 0, 0, Math.PI / 2))]); };
  if (f.benne) { fixe.push([box(1.28, 0.03, 1.42), '#15181a', M4(-1.62, H(-1.6) + 0.045, 0)]); secours(M4(-1.95, H(-1.9) + 0.16, 0.28, Math.PI / 2 - 0.12)); secours(M4(-1.35, H(-1.4) + 0.2, -0.2, Math.PI / 2 - 0.1)); for (const s of S) fixe.push([tube([-1.02, 1.34, s * 0.78], [-1.06, 1.86, s * 0.66], 0.035, 8), blanc], [tube([-1.06, 1.86, s * 0.66], [-1.85, 1.38, s * 0.76], 0.03, 8), blanc]); fixe.push([tube([-1.06, 1.86, -0.66], [-1.06, 1.86, 0.66], 0.035, 8), blanc]); }
  else if (type === 'atlas') secours(M4(a + 0.02, 1.22, 0.02, 0, Math.PI / 2 - 0.02, 0, 0.88)); else secours(M4(a + (type === 'fennec' ? 0.34 : 0.62), H(a + 0.5) + 0.17, 0, Math.PI / 2 - 0.1));
  if (f.tubes) for (const s of S) fixe.push([tube([x1, y1, s * lt], [a + 0.12, H(a + 0.12) + 0.04, s * lt * 0.85], 0.028, 8), f.ouvert ? noir : blanc], [tube([lerp(x1, a, 0.5), lerp(y1, H(a + 0.12), 0.5) + 0.01, s * lt * 0.92], [x0 + 0.2, y0, s * lt], 0.02, 6), f.ouvert ? noir : blanc]);

  // Prise d'air, aileron, rampe de phares, antennes, rétroviseurs, détails de capot
  if (f.prise === 'toit') { P(box(0.62, 0.13, 0.36), M4((x1 + x2) / 2 - 0.1, ym + 0.1, 0, 0, 0, 0.05)); fixe.push([box(0.02, 0.09, 0.3), '#08090a', M4((x1 + x2) / 2 + 0.215, ym + 0.112, 0)]); }
  if (f.prise === 'capot') { P(box(0.55, 0.12, 0.62), M4(1.45, H(1.45) + 0.06, 0, 0, 0, -0.1)); fixe.push([box(0.02, 0.075, 0.54), '#08090a', M4(1.73, H(1.7) + 0.075, 0)]); }
  if (f.prise === 'dos') { for (const s of S) { P(box(0.5, 0.3, 0.2), M4(-1.0, 1.45, s * 0.6, 0, s * 0.12, -0.12)); fixe.push([box(0.02, 0.22, 0.15), '#08090a', M4(-0.75, 1.42, s * 0.585)]); } for (let k = 0; k < 6; k++) detail.push([box(0.06, 0.015, 0.8), '#111', M4(-1.35 - k * 0.09, H(-1.35 - k * 0.09) + 0.045, 0, 0, 0, 0.4)]); }
  if (type !== 'fennec') { P(box(0.36, 0.03, lt * 2 + 0.24), M4(x1 - 0.2, y1 + 0.13, 0, 0, 0, 0.14)); for (const s of S) fixe.push([box(0.38, 0.16, 0.02), noir, M4(x1 - 0.18, y1 + 0.09, s * (lt + 0.12))]); }
  const xl = x2 + 0.03, yl = y2 + 0.13; fixe.push([tube([xl - 0.05, yl - 0.02, -lt * 0.85], [xl - 0.05, yl - 0.02, lt * 0.85], 0.022, 7), noir]); for (let k = 0; k < 4; k++) { const z = (k - 1.5) * lt * 0.46; fixe.push([cyl(0.1, 0.075, 0.09, 12), '#1a1d1e', M4(xl, yl, z, 0, 0, -Math.PI / 2)]); phares.push([cyl(0.086, 0.086, 0.02, 14), '#fff', M4(xl + 0.045, yl, z, 0, 0, Math.PI / 2)]); }
  for (const [x, z, h] of [[x1 + 0.12, 0.42, 1.05], [x1 + 0.2, -0.36, 0.6]]) detail.push([tube([x, ym, z], [x - h * 0.28, ym + h, z], 0.011, 4, 0.004), noir], [cyl(0.03, 0.04, 0.05, 8), noir, M4(x, ym + 0.05, z)]); detail.push([cyl(0.075, 0.08, 0.03, 12), '#e9e6dd', M4(lerp(x1, x2, 0.75), ym + 0.075, 0.38)]);
  for (const s of S) { const x = x3 - 0.28, y = H(x) + 0.17; P(boule(1, 10, 8), M4(x, y, s * (lb + 0.2), 0, 0, 0, 0.075, 0.075, 0.12)); detail.push([tube([x, y - 0.03, s * (lb + 0.12)], [x + 0.02, y - 0.12, s * (lb - 0.02)], 0.016, 5), noir], [box(0.012, 0.1, 0.17), '#9fb4bd', M4(x - 0.07, y, s * (lb + 0.2))]); const xc = lerp(x3, b, 0.55); detail.push([box(0.1, 0.012, 0.03), '#d8351b', M4(xc, H(xc) + 0.035, s * W(xc) * 0.42)]); if (!f.ouvert && f.arche) detail.push([box(0.17, 0.025, 0.025), noir, M4(xb + 0.02, H(xb) - 0.21, s * (W(xb) + 0.002))]);
    detail.push([tube([x3 + 0.05, y3 + 0.035, s * 0.12 - 0.2], [lerp(x3, x2, 0.45) + 0.045, lerp(y3, y2, 0.45) + 0.045, s * 0.22 - 0.12], 0.009, 4), noir]);
    if (type === 'atlas' || type === 'harmattan') detail.push([box(0.95, 0.06, 0.26), '#c98a2b', M4(type === 'atlas' ? -0.62 : -0.45, ym + 0.085, s * lt * 0.72)]); }
  const G = { pein: fusion(pein), fixe: fusion(fixe), detail: fusion(detail), verre: fusion(verre), phares: fusion(phares), feux: fusion(feux), roue: roue(r, !mobile), f, avant: b, arr: a, toit: ym };
  return (cache[cle] = G);
}

// ---- Livrée ----
const MARQUES = ['OASIS OIL', 'HALIMA', 'KRONO', 'SIROKO', 'ATLANTIS', 'VOLT+', 'DUNA TYRES', 'ORYX', 'MIRAGE', 'TASSILI'];
const police = (x, t, px, l) => { x.font = `italic 800 ${px}px "Arial Narrow",Arial,sans-serif`; x.fillText(t, 0, 0, l); };
function livree(c, mobile) {
  const N = mobile ? 512 : 1024, k = document.createElement('canvas'); k.width = k.height = N; const x = k.getContext('2d'), base = new T.Color(c.couleur), lum = 0.3 * base.r + 0.59 * base.g + 0.11 * base.b, clair = '#f5f1e6', fonce = '#16191b', c2 = lum > 0.32 ? fonce : clair, vif = ['#ffc72c', '#ff5a1f', '#28b7c8', '#f5f1e6', '#d6ff3e'][(c.id * 3) % 5], st = c.id % 5, f = F[c.type], [xr, xv, r] = f.roues, H = courbe(f.haut), mar = (i) => MARQUES[(c.id * 3 + i) % MARQUES.length];
  x.fillStyle = c.couleur; x.fillRect(0, 0, N, N); x.textAlign = 'center'; x.textBaseline = 'middle';
  const forme = (coul, pts) => { x.fillStyle = coul; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.fill(); };
  // Flancs : repère en mètres, y vers le haut
  for (const z of [0, 1]) {
    const v0 = z ? 0.36 : 0.68, sx = N / V.l, sy = (0.3 * N) / V.hy; x.save(); x.beginPath(); x.rect(0, N * (1 - v0 - 0.31), N, N * 0.32); x.clip(); x.translate(0, N * (1 - v0)); x.scale(z ? -sx : sx, -sy); x.translate(z ? -V.l - V.x0 : -V.x0, -V.y0);
    if (st === 0) { forme(c2, [[-2.6, 0.3], [-2.6, 1.05], [-0.4, 0.86], [2.6, 0.62], [2.6, 0.3]]); forme(vif, [[-2.6, 1.05], [-2.6, 1.13], [-0.4, 0.92], [2.6, 0.67], [2.6, 0.62], [-0.4, 0.86]]); }
    else if (st === 1) { for (let i = 0; i < 4; i++) forme(i === 3 ? vif : c2, [[-1.35 + i * 0.3, 0.3], [-1.17 + i * 0.3, 0.3], [-0.62 + i * 0.3, 2.1], [-0.8 + i * 0.3, 2.1]]); }
    else if (st === 2) { forme(c2, [[-2.6, 0.3], [-2.6, 2.1], [-1, 2.1], [-1.45, 0.3]]); forme(vif, [[-1.45, 0.3], [-1, 2.1], [-0.88, 2.1], [-1.33, 0.3]]); }
    else if (st === 3) { forme(c2, [[2.6, 0.3], [2.6, 2.1], [0.55, 2.1], [1.15, 1], [0.7, 0.3]]); forme(vif, [[0.55, 2.1], [1.15, 1], [0.7, 0.3], [0.58, 0.3], [1.03, 1], [0.43, 2.1]]); }
    else { forme(c2, [[-2.6, 1.02], [2.6, 0.92], [2.6, 0.84], [-2.6, 0.9]]); forme(vif, [[-2.6, 0.87], [2.6, 0.81], [2.6, 0.775], [-2.6, 0.81]]); }
    // Lignes de porte, trappe, ouïes
    if (f.arche) { x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 0.011; const a = xr + f.arche + 0.13, b = xv - f.arche - 0.06, y = H(0); x.beginPath(); x.moveTo(a + 0.06, y + 0.05); x.lineTo(a, y - 0.35); x.lineTo(a + 0.1, f.bas + 0.06); x.lineTo(b - 0.04, f.bas + 0.06); x.lineTo(b, y - 0.3); x.lineTo(b - 0.03, y + 0.05); x.stroke(); x.beginPath(); x.moveTo(xv - 0.1, y - 0.08); x.lineTo(f.haut.at(-1)[0], H(1.9) - 0.12); x.stroke(); x.beginPath(); x.arc(xr - 0.02, r + f.arche + 0.1, 0.05, 0, 7); x.stroke(); for (let i = 0; i < 4; i++) forme('rgba(8,10,11,.8)', [[b + 0.02 + i * 0.035, y - 0.24], [b + 0.035 + i * 0.035, y - 0.24], [b + 0.055 + i * 0.035, y - 0.12], [b + 0.04 + i * 0.035, y - 0.12]]); }
    const txt = (t, px, py, h, l, coul) => { x.save(); x.translate(px, py); x.scale((z ? -1 : 1) / sx, -1 / sy); x.scale(1, sy / sx); x.fillStyle = coul; police(x, t, h * sx, l * sx); x.restore(); };
    // Plaque de course sur la porte
    const px = f.arche ? -0.02 : 0, py = f.arche ? H(0) - 0.34 : 0.72, lh = f.arche ? 0.44 : 0.36, lw = f.arche ? 0.78 : 0.66; forme('#f7f4ea', [[px - lw / 2, py - lh / 2], [px + lw / 2, py - lh / 2], [px + lw / 2, py + lh / 2], [px - lw / 2, py + lh / 2]]); forme('#ff5a1f', [[px - lw / 2, py + lh / 2 - 0.085], [px + lw / 2, py + lh / 2 - 0.085], [px + lw / 2, py + lh / 2], [px - lw / 2, py + lh / 2]]); txt(String(c.numero), px, py - 0.045, 0.32, lw * 0.9, '#111'); txt('RALLY-AVENTURE', px, py + lh / 2 - 0.043, 0.06, lw * 0.85, '#fff');
    if (f.arche) { const sur = (a) => (st === 2 && a < 0) || (st === 3 && a > 0) ? (c2 === clair ? fonce : clair) : c2; txt(mar(0), xr + 0.02, H(xr) - 0.1, 0.12, 0.72, sur(-1)); txt(mar(1), xv + 0.05, H(xv) - 0.11, 0.09, 0.55, sur(1)); txt(mar(2), 0, f.bas + 0.12, 0.085, 0.7, st === 0 ? vif : c2); }
    x.restore();
  }
  // Dessus, lu depuis l'arrière
  { const sx = N / V.l, sz = (0.32 * N) / (2 * V.hz); x.save(); x.beginPath(); x.rect(0, N * 0.65, N, N * 0.35); x.clip(); x.translate(-V.x0 * sx, N * (0.98 - 0.16)); x.scale(sx, -sz);
    if (st === 0 || st === 4) { forme(c2, [[-2.6, -0.2], [2.6, -0.2], [2.6, 0.2], [-2.6, 0.2]]); forme(vif, [[-2.6, 0.25], [2.6, 0.25], [2.6, 0.3], [-2.6, 0.3]]); forme(vif, [[-2.6, -0.25], [2.6, -0.25], [2.6, -0.3], [-2.6, -0.3]]); } else if (st === 2) { forme(c2, [[-2.6, -1.2], [-1, -1.2], [-1, 1.2], [-2.6, 1.2]]); forme(vif, [[-1, -1.2], [-0.88, -1.2], [-0.88, 1.2], [-1, 1.2]]); } else if (st === 3) { forme(c2, [[0.7, -1.2], [2.6, -1.2], [2.6, 1.2], [0.7, 1.2], [1.2, 0]]); } else for (const s of [-1, 1]) forme(c2, [[-2.6, s * 0.42], [2.6, s * 0.3], [2.6, s * 0.46], [-2.6, s * 0.66]]);
    x.strokeStyle = 'rgba(0,0,0,.55)'; x.lineWidth = 0.012; const xc = f.cab[3][0] + 0.06, xe = f.haut.at(-1)[0] - 0.16; x.beginPath(); x.moveTo(xc, -0.72); x.lineTo(xe, -0.58); x.lineTo(xe, 0.58); x.lineTo(xc, 0.72); x.stroke();
    const mur = (t, a, h, l, coul, fond) => { x.save(); x.translate(a, 0); if (fond) { x.fillStyle = fond; x.fillRect(-h * 0.62, -l / 2, h * 1.24, l); } x.scale(1 / sx, -1 / sz); x.transform(0, -(sz / sx), -1, 0, 0, 0); x.fillStyle = coul; police(x, t, h * sx, l * sx); x.restore(); };
    mur(String(c.numero), (f.cab[1][0] + f.cab[2][0]) / 2, 0.42, 0.8, '#111', '#f7f4ea'); mur(mar(3), lerp(f.cab[3][0], f.haut.at(-1)[0], 0.5), 0.2, 0.9, st === 0 || st === 4 ? vif : c2);
    x.restore(); }
  const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** Poussière et boue : gagnent la caisse par le bas au fil des kilomètres. */
function salissure(m, u, force = 1) {
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;uniform float abime;uniform float graine;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc=position;float bo=sin(position.x*4.1+graine)*sin(position.y*5.3+1.)*sin(position.z*3.7+graine*2.);transformed.xz*=1.-max(0.,bo-.08)*.17*abime;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLoc;uniform float sale;uniform float abime;uniform float graine;uniform vec3 terre;float sh(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}float sn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(sh(i),sh(i+vec3(1,0,0)),f.x),mix(sh(i+vec3(0,1,0)),sh(i+vec3(1,1,0)),f.x),f.y),mix(mix(sh(i+vec3(0,0,1)),sh(i+vec3(1,0,1)),f.x),mix(sh(i+vec3(0,1,1)),sh(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat bruit=.6*sn(vLoc*5.)+.4*sn(vLoc*17.);float crasse=clamp(sale*${force.toFixed(2)}*(1.75-vLoc.y*.85+max(0.,-vLoc.x)*.22+(bruit-.5)*1.5),0.,.88);float zone=smoothstep(.72-.42*abime,.9-.3*abime,sn(vLoc*1.7+graine)+.12*(bruit-.5));float raye=${force === 1 ? '1.' : '0.'}*clamp(abime*3.,0.,1.)*zone*smoothstep(.5,.75,sn(vec3(vLoc.x*4.+vLoc.y*3.,vLoc.y*55.,vLoc.z*22.)));diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.05),vec3(.36,.37,.38),bruit),raye);diffuseColor.rgb*=1.-.35*zone*abime;diffuseColor.rgb=mix(diffuseColor.rgb,terre*(.75+.5*bruit),crasse);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,1.,crasse);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=1.-crasse;'); };
  m.customProgramCacheKey = () => 'sale' + force; return eclairer(m);
}
const TERRE = ['#c99a5e', '#a89271', '#8f7a67', '#94552f', '#d0c3a6', '#7c7770'].map((c) => new T.Color(c)), BOUE = new T.Color('#4d3828');
let halo = null; const ombres = new Map();
/** Ombre de contact d'un modèle : douce sous la caisse, dense sous chaque pneu. l, w : taille du tapis en mètres ; cx : son centre. */
function contact(l, w, cx, [xr, xv, , vo]) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'), tache = (px, pz, rx, rz, a, m) => { const X = ((px - cx) / l + 0.5) * 128, Y = (pz / w + 0.5) * 64; x.save(); x.translate(X, Y); x.scale((rx / l) * 128, (rz / w) * 64); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(m, `rgba(0,0,0,${a * 0.8})`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
  tache(cx, 0, l * 0.5, w * 0.48, 0.62, 0.5); for (const a of [xr, xv]) for (const b of [-vo, vo]) tache(a, b, 0.42, 0.27, 0.85, 0.35); return new T.CanvasTexture(c);
}
const rond = (f) => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); f(g); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); };

export class Voiture3D {
  constructor(c, qualite) {
    this.c = c; const P = (this.P = pieces(c.type, qualite.mobile)), g = (this.g = new T.Group()), env = qualite.env ?? null; this.corps = new T.Group(); g.add(this.corps); this.roues = [];
    this.u = { abime: { value: 0 }, graine: { value: 1 + (c.id * 1.7) % 6 }, sale: { value: 0 }, terre: { value: TERRE[1].clone() } };
    const peinture = new (qualite.mobile ? T.MeshStandardMaterial : T.MeshPhysicalMaterial)({ map: livree(c, qualite.mobile), roughness: 0.42, metalness: 0.15, envMap: env, ...(qualite.mobile ? {} : { clearcoat: 0.6, clearcoatRoughness: 0.12 }) });
    const mat = salissure(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15, envMap: env, side: T.DoubleSide }), this.u, 0.8); salissure(peinture, this.u); const pneus = salissure(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1, envMap: env }), { sale: this.u.sale, terre: this.u.terre, abime: { value: 0 }, graine: this.u.graine }, 0.55);
    this.mPhare = new T.MeshBasicMaterial({ color: '#cfd6d8' }); this.mFeu = new T.MeshBasicMaterial({ color: '#5a0d08' }); this.mVerre = new T.MeshStandardMaterial({ color: '#0f1a1e', roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.52, envMap: env, side: T.DoubleSide, depthWrite: false }); this.mats = [peinture, mat, pneus, this.mVerre];
    for (const [geo, m, o_] of [[P.pein, peinture, 1], [P.fixe, mat, 1], [P.detail, mat, 0], [P.phares, this.mPhare, 0], [P.feux, this.mFeu, 0], [P.verre, this.mVerre, 0]]) { const o = new T.Mesh(geo, m); o.castShadow = !!o_; o.receiveShadow = m !== this.mVerre; this.corps.add(o); if (geo === P.detail) this.detail = o; }
    const [xr, xv, r, vo] = P.f.roues; for (const x of [xv, xr]) for (const z of [-1, 1]) { const pv = new T.Group(), m = new T.Mesh(P.roue, pneus); m.castShadow = true; m.receiveShadow = true; pv.position.set(x, r, z * vo); pv.add(m); g.add(pv); this.roues.push({ pv, m, av: x > 0, r }); }
    // Ombre de contact sous la caisse
const lO = (P.avant - P.arr) * 1.22, wO = vo * 2.9, cO = (P.avant + P.arr) / 2; if (!ombres.has(c.type)) ombres.set(c.type, contact(lO, wO, cO, P.f.roues)); const om = new T.Mesh(new T.PlaneGeometry(lO, wO), new T.MeshBasicMaterial({ map: ombres.get(c.type), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8 })); om.rotation.x = -Math.PI / 2; om.position.set((P.avant + P.arr) / 2, 0.05, 0); g.add(om);
    // Halo de phares visible de loin
    halo ??= rond((d) => { for (let k = 0; k <= 10; k++) d.addColorStop(k / 10, `rgba(255,244,218,${((1 - k / 10) ** 3.2).toFixed(3)})`); });
    this.halo = new T.Sprite(new T.SpriteMaterial({ map: halo, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.halo.position.set(P.avant + 0.3, 1, 0); this.corps.add(this.halo);
    this.rot = 0;
  }
  /** km : distance depuis le dernier lavage ; surf : surface roulée ; humide : 0 à 1. */
  salir(km, surf, humide) { this.u.sale.value = clamp(0.02 + km / 300, 0, 0.55) * (1 + 0.35 * humide); this.u.terre.value.lerp(this.teinte ??= new T.Color(), 0.02); this.teinte.copy(TERRE[surf]).lerp(BOUE, humide * 0.7); }
  /** Ce que tout le monde voit : pneu à plat et tôle froissée. fl : octet d'état de l'instantané. */
  abimer(fl) { const plat = fl & 1; if (plat && !this.plat) this.crevee = Math.floor(Math.random() * 4); this.plat = plat; this.u.abime.value = ((fl >> 5) & 3) / 3; }
  maj(p, dt, nuit, cam) {
    const pas = Math.min(dt, 0.1); this.rot -= (p.v * pas * (p.accel || 1)) / this.roues[0].r;
    const k = this.plat ? this.crevee : -1, av = k >= 0 ? (k < 2 ? 1 : -1) : 0, cote = k >= 0 ? (k & 1 ? 1 : -1) : 0; this.corps.rotation.set(-p.roulis + 0.032 * cote, 0, p.tangage - 0.022 * av); this.corps.position.y = p.assiette; for (const m of this.mats) m.envMapIntensity = lerp(0.62, 0.8, nuit);
    this.roues.forEach((w, i) => { w.m.rotation.z = this.rot; w.pv.rotation.y = w.av ? -p.volant : 0; w.pv.position.y = (i === k ? 0.76 : 1) * w.r + p.debat[i]; w.pv.scale.set(i === k ? 1.06 : 1, i === k ? 0.76 : 1, i === k ? 1.22 : 1); }); // à plat : le pneu s'écrase et s'élargit
    this.mFeu.color.set(p.frein > 0.08 ? '#ff2a14' : nuit > 0.3 ? '#a01208' : '#5a0d08').multiplyScalar(p.frein > 0.08 ? 2.2 : 1 + nuit); this.mPhare.color.set(nuit > 0.25 ? '#fff4d6' : '#cfd6d8').multiplyScalar(1 + 7 * nuit);
    const a = Math.cos(p.psi) * (cam.x - this.g.position.x) + Math.sin(p.psi) * (cam.z - this.g.position.z), d = Math.hypot(cam.x - this.g.position.x, cam.z - this.g.position.z) || 1; this.detail.visible = d < 170; const f = smooth(4, 11, d) * Math.max(0, a / d) ** 3 * (0.12 + 0.88 * nuit); this.halo.material.opacity = f * 0.8; this.halo.visible = f > 0.02; this.halo.scale.setScalar(1.5 + d * 0.016);
  }
}
