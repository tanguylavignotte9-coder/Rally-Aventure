// Boîte à outils de géométrie, puis végétation et minéraux. Tout est généré par le code.
import * as T from 'three';
import { hash2, clamp, lerp } from '/shared/rng.js';

export const C = (h) => { const c = new T.Color(h); return [c.r, c.g, c.b]; };
/** Fusionne des géométries simples. Couleur : texte, [r,v,b] ou fonction (x, y, z) → [r,v,b]. */
export function fusion(parts) {
  const P = [], N = [], K = [], U = [];
  for (const [g0, coul, mat] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (mat) g.applyMatrix4(mat);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, f = typeof coul === 'function' ? coul : null, c = f ? null : Array.isArray(coul) ? coul : C(coul);
    for (let i = 0; i < p.count; i++) {
      P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i));
      K.push(...(f ? f(p.getX(i), p.getY(i), p.getZ(i)) : c)); U.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
  }
  const g = new T.BufferGeometry();
  for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['color', K, 3], ['uv', U, 2]]) g.setAttribute(k, new T.Float32BufferAttribute(a, n));
  return g;
}
export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
export const box = (x, y, z) => new T.BoxGeometry(x, y, z);
export const cyl = (a, b, h, n = 8, ouvert = false) => new T.CylinderGeometry(a, b, h, n, 1, ouvert);
export const cone = (r, h, n = 7) => plat(new T.ConeGeometry(r, h, n));
export const boule = (r, a = 8, b = 6) => new T.SphereGeometry(r, a, b);
/** Facettes nettes. */
export const plat = (g) => { const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); return q; };
/** Tige entre deux points, éventuellement conique. */
export const tube = (a, b, r = 0.035, n = 6, r2 = r) => {
  const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(r2, r, d.length(), n);
  return g.applyMatrix4(new T.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1)));
};
/** Bloc irrégulier : icosaèdre déformé. */
export const bloc = (r, d, k, gr) => {
  const g = new T.IcosahedronGeometry(r, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const q = 1 + k * (hash2(Math.round((p.getX(i) / r) * 40), Math.round((p.getY(i) / r) * 40 + (p.getZ(i) / r) * 90), gr) - 0.5); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q); }
  g.computeVertexNormals(); return g;
};
/** Dégradé vertical entre deux couleurs. */
export const degrade = (bas, haut, y0, y1) => { const a = C(bas), b = C(haut); return (x, y, z) => { const t = clamp((y - y0) / (y1 - y0) + (hash2(Math.round(x * 9), Math.round(z * 9), 3) - 0.5) * 0.18, 0, 1); return [0, 1, 2].map((i) => lerp(a[i], b[i], t)); }; };

const brins = (n, h, r, bas, haut, ouv = 0.5, l = 0.024) => Array.from({ length: n }, (_, i) => {
  const a = i * 2.4, k = 0.65 + 0.35 * hash2(i, n, 2), H = h * k, d = r * Math.sqrt((i + 0.5) / n), g = new T.BufferGeometry(), lx = Math.cos(a + 1.3) * l, lz = Math.sin(a + 1.3) * l, bx = Math.cos(a) * d, bz = Math.sin(a) * d, px = bx + Math.cos(a) * H * ouv, pz = bz + Math.sin(a) * H * ouv;
  g.setAttribute('position', new T.Float32BufferAttribute([bx - lx, 0, bz - lz, bx + lx, 0, bz + lz, px, H, pz], 3)); g.setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); return [g, degrade(bas, haut, 0, h)];
});
const feuillage = (liste, bas, haut, y0, y1, d) => liste.map(([x, y, z, r, a = 0.85], i) => [bloc(r, d, 0.4, i + 4), degrade(bas, haut, y0, y1), M4(x, y, z, 0, i, 0, 1, a, 1)]);

function sapin(H, L, n, seg, bas, haut, k = 0.16) {
  const p = [[cyl(0.05, H * 0.035, H * 0.9, 6), '#5d4632', M4(0, H * 0.45, 0)]];
  for (let i = 0; i < n; i++) {
    const t = i / n, r = L * (1 - t) ** 0.85 + 0.12, h = (H / n) * 1.75, g = new T.ConeGeometry(r, h, seg, 1, true), q = g.attributes.position;
    for (let j = 0; j < q.count; j++) if (q.getY(j) < 0) { const s = 1 + k * (j % 2 ? 1 : -1); q.setXYZ(j, q.getX(j) * s, q.getY(j) - (j % 2 ? 0.14 : 0) * h, q.getZ(j) * s); }
    p.push([plat(g), degrade(bas, haut, H * 0.1, H), M4(0, H * (0.17 + 0.83 * t) + h * 0.32, 0, 0, i * 1.7)]);
  }
  return fusion(p);
}
function palmier(n, seg, detail) {
  const p = []; let a = [0, 0, 0]; const T_ = detail ? 7 : 2;
  for (let i = 0; i < T_; i++) { const t = (i + 1) / T_, b = [0.9 * t * t, 6.3 * t, 0]; p.push([tube(a, b, 0.2 - 0.07 * t, detail ? 8 : 5, 0.17 - 0.07 * t), i % 2 ? '#8b6f4e' : '#775c40']); a = b; }
  for (let i = 0; i < n; i++) {
    const an = (i / n) * 6.283 + (i % 2) * 0.2, tomb = 0.55 + (i % 3) * 0.28, g = new T.BufferGeometry(), P = [], L = 2.9;
    const pt = (u, s) => { const w = 0.4 * Math.sin(Math.PI * Math.min(1, u * 0.93 + 0.07)) * s, r = L * u; return [a[0] + Math.cos(an) * r - Math.sin(an) * w, a[1] + 0.75 * Math.sin(u * 2.2) - tomb * 1.7 * u * u - Math.abs(s) * 0.16, a[2] + Math.sin(an) * r + Math.cos(an) * w]; };
    for (let j = 0; j < seg; j++) for (const s of [-1, 1]) { const A = pt(j / seg, 0), B = pt((j + 1) / seg, 0), D = pt(j / seg, s), E = pt((j + 1) / seg, s); s > 0 ? P.push(...A, ...D, ...B, ...B, ...D, ...E) : P.push(...A, ...B, ...D, ...B, ...E, ...D); }
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); p.push([g, i % 3 ? '#5b8640' : '#7a9a4c']);
  }
  if (detail) for (let i = 0; i < 6; i++) p.push([boule(0.13, 5, 4), '#b5702c', M4(a[0] + Math.cos(i) * 0.28, a[1] - 0.25 - (i % 2) * 0.15, Math.sin(i) * 0.28)]);
  return fusion(p);
}
const branche = (l, c) => l.map(([a, b, r, r2 = r * 0.6]) => [tube(a, b, r, 6, r2), c]);

/** nom → { pres, loin?, vent, petit? } : version détaillée, version lointaine, souplesse au vent, détail proche seulement. */
export function nature() {
  const roc = degrade('#8f7d6b', '#c4b19a', -0.3, 1.1), mousse = degrade('#7d7a62', '#a9a68f', 0, 1);
  const f1 = [[0, 4.1, 0, 1.5], [1.05, 3.6, 0.5, 1.1], [-0.95, 3.5, -0.4, 1.05], [0.2, 3.3, -1.1, 0.95], [-0.35, 3.2, 1.05, 0.95], [0.3, 5, 0.2, 0.95]], bl = [[0, 5.4, 0, 0.85, 1.3], [0.45, 4.3, 0.3, 0.8, 1.1], [-0.45, 3.9, -0.3, 0.75, 1.1], [0.1, 6.4, 0, 0.5, 1.4]];
  const ac = [[0, 4.6, 0, 1.9, 0.24], [1.5, 4.25, 0.7, 1.3, 0.24], [-1.35, 4.35, -0.5, 1.25, 0.24], [0.2, 4.95, -0.9, 1.1, 0.24], [-0.4, 4.2, 1.4, 1.05, 0.24]];
  const bao = [[0, 7.4, 0, 1.5, 0.5], [2, 6.7, 0.6, 1.2, 0.5], [-1.9, 6.8, -0.5, 1.2, 0.5], [0.3, 6.6, -2, 1.1, 0.5], [-0.3, 6.5, 1.9, 1.1, 0.5]];
  const F = {
    rocher: { pres: [[bloc(0.85, 2, 0.32, 3), roc, M4(0, 0.2, 0, 0, 0, 0.2, 1, 0.75, 1.2)], [bloc(0.48, 1, 0.4, 5), roc, M4(0.85, 0.12, 0.4)], [bloc(0.3, 1, 0.4, 7), roc, M4(-0.7, 0.05, 0.75)], [bloc(0.18, 0, 0.3, 2), roc, M4(0.5, 0.03, 1.1)]], loin: [[bloc(0.85, 1, 0.45, 3), roc, M4(0, 0.2, 0, 0, 0, 0.2, 1, 0.75, 1.2)]] },
    dalles: { pres: [[bloc(1.1, 1, 0.4, 11), roc, M4(0, 0.1, 0, 0, 0, 0.12, 1.3, 0.32, 1)], [bloc(0.9, 1, 0.4, 12), roc, M4(0.35, 0.5, 0.1, 0, 0.7, -0.1, 1.1, 0.3, 0.8)], [bloc(0.55, 1, 0.4, 13), roc, M4(0.2, 0.85, 0, 0, 1.4, 0.1, 1.1, 0.35, 0.9)]], loin: [[bloc(1.2, 0, 0.3, 11), roc, M4(0.1, 0.3, 0, 0, 0, 0.1, 1.2, 0.5, 0.9)]] },
    piton: { pres: [[plat(new T.CylinderGeometry(0.75, 1.5, 2.6, 9, 3)), roc, M4(0, 1.1, 0, 0, 0, 0.06)], [bloc(1.05, 2, 0.3, 21), roc, M4(0.1, 2.9, 0, 0, 0, 0.1, 1.15, 0.75, 1)], [bloc(0.8, 1, 0.4, 22), roc, M4(1.3, 0.3, 0.6)], [bloc(0.6, 1, 0.4, 23), roc, M4(-1.2, 0.2, -0.7)]], loin: [[plat(cyl(0.8, 1.6, 2.8, 6)), roc, M4(0, 1.2, 0)], [bloc(1.1, 0, 0.3, 21), roc, M4(0.1, 2.9, 0)]] },
    buisson: { pres: feuillage([[0, 0.4, 0, 0.55], [0.45, 0.3, 0.2, 0.4], [-0.4, 0.28, 0.25, 0.38], [0.1, 0.3, -0.45, 0.36]], '#6f7a42', '#a9b26a', 0, 0.9, 1), loin: feuillage([[0, 0.35, 0, 0.65]], '#6f7a42', '#a0a964', 0, 0.9, 0), vent: 0.05 },
    epineux: { pres: [...branche(Array.from({ length: 9 }, (_, i) => [[0, 0, 0], [Math.cos(i * 2.4) * (0.4 + (i % 3) * 0.2), 0.55 + (i % 4) * 0.15, Math.sin(i * 2.4) * (0.4 + (i % 3) * 0.2)], 0.03]), '#8d7655'), ...feuillage([[0.1, 0.75, 0, 0.3, 0.5], [-0.3, 0.6, 0.2, 0.25, 0.5]], '#8a8f56', '#b0ad72', 0.3, 1, 0)], loin: feuillage([[0, 0.5, 0, 0.45]], '#857a55', '#a5a06c', 0, 1, 0), vent: 0.04 },
    sapin: { pres: sapin(7.2, 1.75, 8, 14, '#22402b', '#4d7a4c'), loin: sapin(7.2, 1.75, 3, 7, '#26442e', '#48724a', 0), vent: 0.035 },
    epicea: { pres: sapin(9.5, 1.45, 11, 12, '#1f3a30', '#3f6b50'), loin: sapin(9.5, 1.5, 3, 6, '#22402f', '#3d684d', 0), vent: 0.035 },
    feuillu: { pres: [[cyl(0.16, 0.3, 2.8), '#66503c', M4(0, 1.3, 0)], ...branche([[[0, 2.2, 0], [1, 3.4, 0.5], 0.12], [[0, 2.1, 0], [-0.9, 3.3, -0.4], 0.11], [[0, 2.4, 0], [0.2, 3.4, -1], 0.09]], '#66503c'), ...feuillage(f1, '#3f5a2a', '#86a352', 2.2, 5.9, 1)], loin: [[cyl(0.18, 0.26, 2.6, 5), '#66503c', M4(0, 1.3, 0)], ...feuillage([[0, 3.9, 0, 1.75], [0.9, 3.4, 0.5, 1.1]], '#456030', '#7d9a4c', 2.2, 5.7, 0)], vent: 0.05 },
    bouleau: { pres: [[cyl(0.07, 0.15, 5.2), (x, y) => (hash2(Math.round(y * 5), 0, 4) > 0.8 ? [0.12, 0.11, 0.1] : [0.78, 0.76, 0.7]), M4(0, 2.6, 0)], ...feuillage(bl, '#6b8a3c', '#b6c56a', 3, 7, 1)], loin: [[cyl(0.1, 0.14, 4, 4), '#cfcabc', M4(0, 2, 0)], ...feuillage([[0, 4.9, 0, 1.05, 1.6]], '#6f8d40', '#abbb62', 3, 7, 0)], vent: 0.06 },
    acacia: { pres: [...branche([[[0, -0.2, 0], [0.25, 2, 0], 0.24, 0.17], [[0.25, 2, 0], [1.4, 4.1, 0.6], 0.14], [[0.25, 2, 0], [-1.2, 4.2, -0.4], 0.14], [[0.2, 1.8, 0], [0.1, 4.4, -0.7], 0.12], [[0.2, 2.1, 0], [-0.3, 4, 1.2], 0.1]], '#6b5138'), ...feuillage(ac, '#4f6630', '#93a656', 3.9, 5.3, 1)], loin: [[tube([0, -0.2, 0], [0.2, 4.2, 0], 0.22, 5, 0.12), '#6b5138'], ...feuillage([[0, 4.6, 0, 2.4, 0.24]], '#5b7238', '#8a9d52', 4, 5.2, 0)], vent: 0.04 },
    baobab: { pres: [[cyl(0.95, 1.45, 4.6, 12), degrade('#8a705a', '#a68b72', 0, 5), M4(0, 2.2, 0)], ...branche([[[0, 4.2, 0], [2, 6.5, 0.6], 0.42, 0.14], [[0, 4.2, 0], [-1.9, 6.6, -0.5], 0.42, 0.14], [[0, 4.3, 0], [0.2, 7.1, 0], 0.4, 0.15], [[0, 4.2, 0], [0.3, 6.4, -2], 0.36, 0.12], [[0, 4.2, 0], [-0.3, 6.3, 1.9], 0.36, 0.12]], '#947a63'), ...feuillage(bao, '#5a7036', '#8fa252', 6, 8, 1)], loin: [[cyl(0.9, 1.4, 6, 7), '#957b64', M4(0, 2.9, 0)], ...feuillage([[0, 6.9, 0, 2.6, 0.45]], '#5a7036', '#899c50', 6, 8, 0)], vent: 0.02 },
    palmier: { pres: palmier(13, 5, true), loin: palmier(7, 2, false), vent: 0.09 },
    arbreMort: { pres: branche([[[0, -0.2, 0], [0.2, 2, 0.1], 0.18, 0.12], [[0.2, 2, 0.1], [1.1, 3.3, 0.3], 0.1, 0.03], [[0.2, 2, 0.1], [-0.6, 3.5, -0.3], 0.09, 0.03], [[0.12, 1.3, 0], [-0.8, 2.2, 0.5], 0.07, 0.02], [[0.7, 2.7, 0.2], [1.5, 2.9, -0.3], 0.05, 0.015], [[-0.3, 2.9, -0.2], [-0.9, 3.1, 0.3], 0.04, 0.012]], '#9a8871'), loin: branche([[[0, -0.2, 0], [0.2, 2, 0.1], 0.18], [[0.2, 2, 0.1], [1, 3.3, 0.3], 0.08], [[0.2, 2, 0.1], [-0.6, 3.5, -0.3], 0.08]], '#9a8871') },
    souche: { pres: [[cyl(0.3, 0.42, 0.55, 10), '#5e4a37', M4(0, 0.22, 0)], [cyl(0.26, 0.26, 0.02, 10), '#c39d6d', M4(0, 0.51, 0)], [cyl(0.2, 0.26, 3.4, 9), '#6b543f', M4(1.4, 0.24, 1.1, Math.PI / 2, 0, 0.7)], ...branche([[[1.9, 0.4, 0.6], [2.2, 1.1, 0.4], 0.05]], '#6b543f')], loin: [[cyl(0.2, 0.26, 3.4, 5), '#6b543f', M4(1.4, 0.24, 1.1, Math.PI / 2, 0, 0.7)]] },
    termitiere: { pres: [[bloc(0.6, 2, 0.35, 31), degrade('#8a4a2c', '#b8683f', 0, 2.6), M4(0, 0.7, 0, 0, 0, 0, 0.9, 2.1, 0.9)], [bloc(0.45, 1, 0.35, 32), degrade('#8a4a2c', '#b8683f', 0, 2), M4(0.5, 0.35, 0.2, 0, 0, -0.1, 0.8, 1.7, 0.8)]], loin: [[bloc(0.65, 0, 0.3, 31), '#a35a37', M4(0, 0.7, 0, 0, 0, 0, 0.9, 2.1, 0.9)]] },
    cactus: { pres: [[new T.CapsuleGeometry(0.24, 2.6, 4, 10), degrade('#4d6b3c', '#7b9656', 0, 3), M4(0, 1.4, 0)], ...[[0.75, 1.3, 1.1], [-0.65, 1.7, 0.8]].flatMap(([x, y, h]) => [[new T.CapsuleGeometry(0.15, Math.abs(x) - 0.1, 3, 8), '#5c7a45', M4(x / 2, y, 0, 0, 0, Math.PI / 2)], [new T.CapsuleGeometry(0.16, h, 3, 8), '#6b8a4d', M4(x, y + h / 2, 0)]])], loin: [[cyl(0.22, 0.24, 3, 5), '#658349', M4(0, 1.4, 0)], [cyl(0.15, 0.15, 1.2, 4), '#658349', M4(0.7, 1.8, 0)]] },
    cristaux: { pres: Array.from({ length: 7 }, (_, i) => [bloc(0.3 + (i % 3) * 0.14, 0, 0.4, i), degrade('#d9d3c6', '#ffffff', 0, 0.6), M4(Math.cos(i * 2.4) * 0.28 * Math.sqrt(i), 0.05, Math.sin(i * 2.4) * 0.28 * Math.sqrt(i), i, i, 0, 1, 0.8, 1)]), loin: [[bloc(0.6, 0, 0.4, 2), '#f4f1ea', M4(0, 0.05, 0, 0, 0, 0, 1.2, 0.5, 1)]] },
    roseaux: { pres: [...brins(22, 2.1, 0.7, '#6e7d3e', '#b7b56c', 0.18, 0.03), ...Array.from({ length: 5 }, (_, i) => [cyl(0.05, 0.05, 0.3, 5), '#7a5230', M4(Math.cos(i * 2) * 0.4, 1.9 - i * 0.07, Math.sin(i * 2) * 0.4)])], loin: brins(7, 2.1, 0.6, '#6e7d3e', '#b7b56c', 0.2, 0.14), vent: 0.16 },
    // Petits détails : visibles seulement près de la caméra
    herbe: { pres: brins(22, 0.5, 0.42, '#5f7a34', '#a9ba62'), vent: 0.12, petit: true },
    touffe: { pres: brins(26, 0.7, 0.24, '#94803f', '#d6c280', 0.5), vent: 0.1, petit: true },
    fleurs: { pres: [...brins(14, 0.4, 0.35, '#5f7a34', '#94ab54'), ...Array.from({ length: 6 }, (_, i) => [plat(new T.OctahedronGeometry(0.038, 0)), ['#e8c33c', '#f2eee2', '#c8553d'][i % 3], M4(Math.cos(i * 2.4) * 0.1 * i ** 0.7, 0.36 + (i % 3) * 0.05, Math.sin(i * 2.4) * 0.1 * i ** 0.7)])], vent: 0.1, petit: true },
    fougere: { pres: brins(18, 0.62, 0.12, '#33542b', '#7fa14c', 0.9, 0.055), vent: 0.08, petit: true },
    cailloux: { pres: Array.from({ length: 6 }, (_, i) => [bloc(0.07 + (i % 3) * 0.05, 0, 0.5, i + 40), i % 2 ? '#b5a38d' : '#94826f', M4(Math.cos(i * 2.4) * 0.24 * Math.sqrt(i), 0.03, Math.sin(i * 2.4) * 0.24 * Math.sqrt(i), i)]), petit: true },
    pierre: { pres: [[bloc(0.24, 1, 0.45, 51), mousse, M4(0, 0.06, 0, 0, 0, 0, 1.2, 0.7, 1)], [bloc(0.12, 0, 0.45, 52), mousse, M4(0.32, 0.03, 0.1)]], petit: true },
    os: { pres: [[tube([-0.5, 0.1, 0], [0.5, 0.12, 0], 0.045), '#e8e0cd'], ...[-0.35, -0.15, 0.05, 0.25].flatMap((x) => [-1, 1].map((s) => [tube([x, 0.12, 0], [x + 0.05, 0.3, s * 0.24], 0.022, 4, 0.012), '#e8e0cd'])), [bloc(0.16, 1, 0.2, 3), '#efe8d8', M4(0.72, 0.13, 0, 0, 0, 0, 1.5, 0.9, 0.8)]], petit: true },
  };
  for (const f of Object.values(F)) for (const k of ['pres', 'loin']) if (Array.isArray(f[k])) f[k] = fusion(f[k]);
  return F;
}
/** Végétation par biome : [grands éléments], [petits détails], avec leurs poids ; dens = densité des petits détails. */
export const DECOR = {
  dunes: { grand: [['epineux', 0.5], ['arbreMort', 0.15], ['rocher', 0.2], ['palmier', 0.15]], petit: [['touffe', 0.62], ['pierre', 0.15], ['cailloux', 0.2], ['os', 0.03]], dens: 0.3 },
  piste: { grand: [['epineux', 0.3], ['buisson', 0.24], ['rocher', 0.26], ['dalles', 0.1], ['cactus', 0.07], ['arbreMort', 0.03]], petit: [['cailloux', 0.45], ['touffe', 0.33], ['pierre', 0.21], ['os', 0.01]], dens: 0.85 },
  rocaille: { grand: [['rocher', 0.4], ['dalles', 0.26], ['piton', 0.14], ['epineux', 0.13], ['cactus', 0.07]], petit: [['cailloux', 0.55], ['pierre', 0.35], ['touffe', 0.1]], dens: 1.1 },
  montagne: { grand: [['sapin', 0.32], ['epicea', 0.32], ['rocher', 0.17], ['dalles', 0.09], ['buisson', 0.06], ['souche', 0.04]], petit: [['herbe', 0.5], ['fleurs', 0.12], ['cailloux', 0.23], ['pierre', 0.15]], dens: 1 },
  oued: { grand: [['palmier', 0.33], ['roseaux', 0.17], ['buisson', 0.2], ['rocher', 0.16], ['piton', 0.07], ['epineux', 0.07]], petit: [['cailloux', 0.42], ['pierre', 0.25], ['touffe', 0.18], ['herbe', 0.15]], dens: 1 },
  chott: { grand: [['cristaux', 0.93], ['arbreMort', 0.07]], petit: [['cailloux', 0.6], ['touffe', 0.38], ['os', 0.02]], dens: 0.22 },
  savane: { grand: [['acacia', 0.21], ['epineux', 0.24], ['buisson', 0.26], ['termitiere', 0.13], ['baobab', 0.035], ['rocher', 0.085], ['arbreMort', 0.04]], petit: [['touffe', 0.72], ['herbe', 0.16], ['cailloux', 0.12]], dens: 1.5 },
  foret: { grand: [['sapin', 0.27], ['epicea', 0.24], ['feuillu', 0.2], ['bouleau', 0.13], ['buisson', 0.1], ['souche', 0.06]], petit: [['fougere', 0.38], ['herbe', 0.4], ['fleurs', 0.08], ['pierre', 0.14]], dens: 1.5 },
  plaine: { grand: [['feuillu', 0.34], ['bouleau', 0.18], ['buisson', 0.42], ['rocher', 0.06]], petit: [['herbe', 0.68], ['fleurs', 0.25], ['pierre', 0.07]], dens: 1.6 },
};
