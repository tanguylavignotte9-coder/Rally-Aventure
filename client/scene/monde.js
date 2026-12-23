// Monde 3D : relief par tuiles, ruban de route, décor, ciel. L'origine flotte avec la caméra
// (le parcours fait plus de 1000 km, bien trop pour la précision des cartes graphiques).
import * as T from 'three';
import { STEP, BIOMES, SURFACES, baseHeight, melange } from '/shared/route.js';
import { hash2, noise2, smooth, clamp, lerp } from '/shared/rng.js';

const C = (h) => { const c = new T.Color(h); return [c.r, c.g, c.b]; };
// sol bas, sol haut, pente
const SOLS = { dunes: ['#dca765', '#edc58a', '#c98d4e'], piste: ['#b8976a', '#c7a97c', '#8d6e50'], rocaille: ['#8f6a55', '#a88067', '#6d4b3e'], montagne: ['#7d8058', '#a39a83', '#77695b'], oued: ['#a06b4a', '#bd8559', '#87492f'], chott: ['#e3dccb', '#eee9dc', '#c9bfa8'], savane: ['#a8924d', '#bda75c', '#8d5b38'], foret: ['#56693a', '#6e7a46', '#66543c'], plaine: ['#8c9a4c', '#b3a859', '#7d6a45'] };
const SOL = BIOMES.map((b) => SOLS[b.id].map(C));
const COUL_ROUTE = ['#dcae6c', '#b9a585', '#a08672', '#b26f49', '#ddd2ba', '#626163'].map(C);
// Décor : [type, poids]
const DECOR = { dunes: [['touffe', 1]], piste: [['buisson', 0.6], ['rocher', 0.4]], rocaille: [['rocher', 0.8], ['buisson', 0.2]], montagne: [['sapin', 0.62], ['rocher', 0.38]], oued: [['palmier', 0.35], ['buisson', 0.4], ['rocher', 0.25]], chott: [], savane: [['acacia', 0.2], ['touffe', 0.5], ['buisson', 0.3]], foret: [['sapin', 0.6], ['feuillu', 0.3], ['buisson', 0.1]], plaine: [['feuillu', 0.45], ['buisson', 0.3], ['touffe', 0.25]] };
const TYPES = ['rocher', 'buisson', 'touffe', 'sapin', 'feuillu', 'acacia', 'palmier'];
const TUILE = 320, RAYON = 1500, LOIN = 2560, RLOIN = 15000;

/** Fusionne des géométries simples en leur donnant une couleur par sommet. */
export function fusion(parts) {
  const P = [], N = [], K = [], U = [];
  for (const [g0, coul, mat] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone(); if (mat) g.applyMatrix4(mat); if (mat || !g.attributes.normal) g.computeVertexNormals();
    const c = Array.isArray(coul) ? coul : C(coul), p = g.attributes.position; P.push(...p.array); N.push(...g.attributes.normal.array); for (let i = 0; i < p.count; i++) K.push(...c); if (g.attributes.uv) U.push(...g.attributes.uv.array); else for (let i = 0; i < p.count * 2; i++) U.push(0);
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); return g;
}
export const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
const bosse = (g, k, gr) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = 1 + k * (hash2(Math.round(p.getX(i) * 50), Math.round(p.getY(i) * 50 + p.getZ(i) * 90), gr) - 0.5); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q); } g.computeVertexNormals(); return g; };

function formes() {
  const ico = (r, d = 1) => new T.IcosahedronGeometry(r, d), cone = (r, h, n = 7) => new T.ConeGeometry(r, h, n), cyl = (a, b, h, n = 6) => new T.CylinderGeometry(a, b, h, n);
  const palmes = []; for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; palmes.push([cone(0.42, 3.1, 4), i % 2 ? '#5f8a3c' : '#4c7a35', new T.Matrix4().makeRotationY(a).multiply(M4(1.35, 6.1, 0, 0, 0, -1.95, 1, 1, 0.32))]); }
  const brins = []; for (let i = 0; i < 7; i++) { const a = i * 2.4; brins.push([cone(0.05, 0.75 + (i % 3) * 0.2, 3), i % 2 ? '#c2ab62' : '#a59450', M4(Math.cos(a) * 0.16, 0.32, Math.sin(a) * 0.16, Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45)]); }
  return {
    rocher: fusion([[bosse(ico(0.8), 0.55, 3), '#b09b86', M4(0, 0.2, 0, 0, 0, 0, 1, 0.75, 1.15)], [bosse(ico(0.45), 0.5, 5), '#bda892', M4(0.8, 0.12, 0.35)]]),
    buisson: fusion([[bosse(ico(0.6), 0.5, 1), '#8b9555', M4(0, 0.35, 0, 0, 0, 0, 1, 0.75, 1)], [bosse(ico(0.42), 0.5, 2), '#a0a35f', M4(0.45, 0.28, 0.2)]]),
    touffe: fusion(brins),
    sapin: fusion([[cyl(0.13, 0.22, 1.6), '#5d4632', M4(0, 0.8, 0)], [cone(1.75, 3, 8), '#2f4c33', M4(0, 2.6, 0)], [cone(1.35, 2.6, 8), '#375a3a', M4(0, 4.2, 0, 0, 0.4)], [cone(0.85, 2.3, 8), '#426a43', M4(0, 5.8, 0, 0, 0.8)]]),
    feuillu: fusion([[cyl(0.16, 0.26, 2.6), '#66503c', M4(0, 1.3, 0)], [bosse(ico(1.7), 0.35, 8), '#5b7a3a', M4(0, 3.9, 0, 0, 0, 0, 1, 0.9, 1)], [bosse(ico(1.15), 0.35, 9), '#6d8a45', M4(1, 3.3, 0.5)], [bosse(ico(1), 0.35, 6), '#4f6d35', M4(-0.9, 3.4, -0.5)]]),
    acacia: fusion([[cyl(0.12, 0.22, 3.4), '#6b5138', M4(0, 1.6, 0, 0, 0, 0.12)], [cyl(0.07, 0.11, 1.8), '#6b5138', M4(0.5, 3.4, 0, 0, 0, -0.8)], [bosse(ico(2.3), 0.35, 4), '#6f8440', M4(0, 4.4, 0, 0, 0, 0, 1, 0.23, 1)], [bosse(ico(1.4), 0.35, 7), '#81934a', M4(1.2, 4.7, 0.6, 0, 0, 0, 1, 0.24, 1)]]),
    palmier: fusion([[cyl(0.13, 0.22, 6.2, 7), '#83684a', M4(0, 3.1, 0, 0, 0, 0.03)], ...palmes]),
  };
}

function textureChemin(goudron) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d'), im = x.createImageData(256, 512);
  for (let j = 0; j < 512; j++) for (let i = 0; i < 256; i++) {
    const u = Math.abs(i - 128) / 128, g = (hash2(i, j, 4) - 0.5) * (goudron ? 16 : 42) + noise2(i / 9, (j % 512) / 11, 5) * (goudron ? 5 : 17); let v = 222 + g;
    if (!goudron) { v -= 40 * Math.exp(-(((u - 0.34) / 0.12) ** 2)) * (0.8 + 0.3 * noise2(i / 20, j / 30, 9)); v += 16 * Math.exp(-((u / 0.12) ** 2)); if (u > 0.86) v += 20 * hash2(i >> 2, j >> 2, 6) - 6; }
    else { if (u > 0.86 && u < 0.895) v = 430; if (u < 0.022 && j % 256 < 118) v = 430; v -= 12 * Math.exp(-(((u - 0.45) / 0.14) ** 2)); }
    const k = (j * 256 + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.min(255, v); im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.wrapT = T.RepeatWrapping; t.wrapS = T.MirroredRepeatWrapping; t.anisotropy = 8; t.colorSpace = T.SRGBColorSpace; return t;
}
function toile(w, hh, f) { const c = document.createElement('canvas'); c.width = w; c.height = hh; f(c.getContext('2d'), w, hh); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }

export class Monde {
  constructor(route, scene, qualite) {
    this.route = route; this.scene = scene; this.q = qualite; this.g = new T.Group(); scene.add(this.g);
    this.ox = 0; this.oz = 0; this.tuiles = new Map(); this.loin = new Map(); this.rubans = new Map(); this.lieux = []; this.attente = [];
    const grain = toile(256, 256, (x) => { const im = x.createImageData(256, 256); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const k = (j * 256 + i) * 4, per = (f, s) => { const a = i / f, b = j / f, n = 256 / f, w = (q) => ((q % n) + n) % n, ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib; return lerp(lerp(hash2(w(ia), w(ib), s), hash2(w(ia + 1), w(ib), s), fa), lerp(hash2(w(ia), w(ib + 1), s), hash2(w(ia + 1), w(ib + 1), s), fa), fb); }; const v = 178 + 34 * per(32, 1) + 22 * per(8, 2) + 26 * hash2(i, j, 3) - (hash2(i >> 1, j >> 1, 8) > 0.985 ? 60 : 0); im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; } x.putImageData(im, 0, 0); }); grain.wrapS = grain.wrapT = T.RepeatWrapping;
    this.mSol = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, map: grain }); this.mSol.color.setScalar(1.45);
    this.mLoin = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.mLoin.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMonde=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(length(vMonde.xz)<1180.) discard;'); };
    this.mRoute = [false, true].map((g) => new T.MeshStandardMaterial({ vertexColors: true, map: textureChemin(g), roughness: g ? 0.88 : 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const F = formes(), cap = qualite.mobile ? 2200 : 6500; this.decor = {};
    for (const t of TYPES) { const m = new T.InstancedMesh(F[t], new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: t === 'rocher' }), cap); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; this.decor[t] = m; this.g.add(m); }
    this.ciel(); this.objets();
  }
  detruire() { this.scene.remove(this.g); this.scene.remove(this.dome); this.g.traverse((o) => { o.geometry?.dispose(); }); }

  // ---- Hauteurs ----
  indexX(x) { const X = this.route.X; let a = 0, b = this.route.N - 1; while (a < b) { const m = (a + b) >> 1; if (X[m] < x) a = m + 1; else b = m; } return a; }
  bande(x0, x1) { return [Math.max(0, this.indexX(x0) - 1), Math.min(this.route.N - 1, this.indexX(x1) + 1)]; }
  /** Terrain final : relief naturel raccordé au terrassement de la route. */
  hauteur(x, z, a, b) {
    const R = this.route, h0 = baseHeight(R, x, z); if (a === undefined) [a, b] = this.bande(x - 62, x + 62);
    let best = 3844, k = -1; for (let i = a; i <= b; i++) { const dx = x - R.X[i], dz = z - R.Z[i], d = dx * dx + dz * dz; if (d < best) { best = d; k = i; } }
    if (k < 0) return h0;
    const th = R.TH[k], al = (x - R.X[k]) * Math.cos(th) + (z - R.Z[k]) * Math.sin(th), d = Math.abs((z - R.Z[k]) * Math.cos(th) - (x - R.X[k]) * Math.sin(th)), dd = Math.max(d, Math.sqrt(best) - 4), y = R.Y[k] + R.GR[k] * clamp(al, -5, 5), hw = R.HW[k] + 5 + this.aire(k), L = clamp(14 + Math.abs(h0 - y) * 1.7, 14, 52 - Math.min(20, hw - 9));
    return lerp(y - 0.32, h0, smooth(hw, hw + L, dd));
  }
  aire(k) { for (const b of this.route.bivouacs) { const d = Math.abs(b.s - k * STEP); if (d < 330) return 24 * smooth(330, 260, d); } return 0; }

  tuile(cx, cz, taille, loin) {
    const R = this.route, x0 = cx * taille, z0 = cz * taille; let [a, b] = this.bande(x0 - 62, x0 + taille + 62), route = false;
    if (!loin) { let i = a; while (i <= b && (R.Z[i] < z0 - 62 || R.Z[i] > z0 + taille + 62)) i++; while (b >= i && (R.Z[b] < z0 - 62 || R.Z[b] > z0 + taille + 62)) b--; a = i; route = a <= b; }
    const n = loin ? 20 : route ? (this.q.mobile ? 56 : 80) : 24, pas = taille / n, w = n + 1, P = new Float32Array((w * w + 4 * w) * 3), NN = new Float32Array(P.length), UV = new Float32Array((P.length / 3) * 2), K = new Float32Array(P.length), H = new Float32Array(w * w), y0 = R.Y[Math.min(a, R.N - 1)];
    for (let j = 0, k = 0; j < w; j++) for (let i = 0; i < w; i++, k++) { const x = x0 + i * pas, z = z0 + j * pas; H[k] = (route ? this.hauteur(x, z, a, b) : baseHeight(R, x, z)) - y0 - (loin ? 14 : 0); }
    const m = {}; for (let j = 0, k = 0; j < w; j++) for (let i = 0; i < w; i++, k++) {
      const x = x0 + i * pas, z = z0 + j * pas; P[k * 3] = i * pas; P[k * 3 + 1] = H[k]; P[k * 3 + 2] = j * pas; UV[k * 2] = (i * pas) / 8; UV[k * 2 + 1] = (j * pas) / 8; melange(R, x, m);
      const gx = (H[j * w + Math.min(n, i + 1)] - H[j * w + Math.max(0, i - 1)]) / (2 * pas), gz = (H[Math.min(n, j + 1) * w + i] - H[Math.max(0, j - 1) * w + i]) / (2 * pas), pente = smooth(0.32, 0.75, Math.hypot(gx, gz)), nl = 1 / Math.hypot(gx, 1, gz), va = clamp(0.5 + 0.55 * noise2(x / 70, z / 70, 91) + 0.25 * noise2(x / 13, z / 13, 92), 0, 1), A = SOL[m.b], B = SOL[m.b2];
      NN[k * 3] = -gx * nl; NN[k * 3 + 1] = nl; NN[k * 3 + 2] = -gz * nl;
      for (let c = 0; c < 3; c++) { const u = lerp(lerp(A[0][c], A[1][c], va), A[2][c], pente), v = lerp(lerp(B[0][c], B[1][c], va), B[2][c], pente); K[k * 3 + c] = lerp(u, v, m.t) * (0.93 + 0.14 * hash2(i, j, cx * 7 + cz)); }
    }
    // Jupes : cachent les fentes entre tuiles de résolutions différentes
    const I = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * w + i; I.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
    let q = w * w; for (const [f, inv] of [[(i) => i, 0], [(i) => n * w + i, 1], [(i) => i * w, 1], [(i) => i * w + n, 0]]) { for (let i = 0; i < w; i++) { const s = f(i); for (let c = 0; c < 3; c++) { P[(q + i) * 3 + c] = P[s * 3 + c]; K[(q + i) * 3 + c] = K[s * 3 + c]; NN[(q + i) * 3 + c] = NN[s * 3 + c]; } P[(q + i) * 3 + 1] -= loin ? 60 : 6; if (i < n) { const u = f(i), v = f(i + 1); inv ? I.push(u, q + i, v, v, q + i, q + i + 1) : I.push(u, v, q + i, v, q + i + 1, q + i); } } q += w; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(K, 3)); g.setAttribute('normal', new T.BufferAttribute(NN, 3)); g.setAttribute('uv', new T.BufferAttribute(UV, 2)); g.setIndex(I);
    const mesh = new T.Mesh(g, loin ? this.mLoin : this.mSol); mesh.receiveShadow = !loin; mesh.userData = { x: x0, z: z0, y: y0 }; this.g.add(mesh);
    if (!loin) mesh.userData.decor = this.semer(cx, cz, x0, z0, H, w, pas, y0, route ? a : 1, route ? b : 0);
    return mesh;
  }

  semer(cx, cz, x0, z0, H, w, pas, y0, a, b) {
    const R = this.route, out = [], m = melange(R, x0 + TUILE / 2, {}), bio = BIOMES[m.t > 0.3 && hash2(cx, cz, 3) < m.t ? m.b2 : m.b], L = DECOR[bio.id]; if (!L.length) return out;
    const proche = a <= b, nb = Math.round(m.veg * (this.q.mobile ? 30 : 78) * (proche ? 1.7 : 0.8));
    for (let i = 0; i < nb; i++) {
      const r = (k) => hash2(cx * 131 + i, cz * 57 + k, 77), route = proche && i % 5 < 3; let x, z;
      if (route) { const k = Math.min(b, a + Math.floor(r(1) * (b - a + 1))), d = (R.HW[k] + 4 + r(2) ** 1.7 * 42) * (r(3) < 0.5 ? -1 : 1); x = R.X[k] - Math.sin(R.TH[k]) * d; z = R.Z[k] + Math.cos(R.TH[k]) * d; if (x < x0 || z < z0 || x >= x0 + TUILE || z >= z0 + TUILE) continue; } else { x = x0 + r(1) * TUILE; z = z0 + r(2) * TUILE; }
      if (proche && noise2(x / 45, z / 45, 12) < -0.45) continue;
      let u = r(5), t = L[0][0]; for (const [n, p] of L) { t = n; if ((u -= p) < 0) break; }
      if (proche) { let ok = true; const arbre = t !== 'touffe' && t !== 'buisson'; for (let k = a; k <= b; k++) { const l = R.HW[k] + (arbre ? 4.6 : 3) + this.aire(k), dx = x - R.X[k], dz = z - R.Z[k]; if (dx * dx + dz * dz < l * l) { ok = false; break; } } if (!ok) continue; }
      const fx = (x - x0) / pas, fz = (z - z0) / pas, i0 = Math.min(w - 2, Math.floor(fx)), j0 = Math.min(w - 2, Math.floor(fz)), tx = fx - i0, tz = fz - j0, k = j0 * w + i0, y = lerp(lerp(H[k], H[k + 1], tx), lerp(H[k + w], H[k + w + 1], tx), tz);
      if (Math.abs(H[k + 1] - H[k]) / pas > 0.7) continue;
      out.push([t, x, y + y0 - 0.12, z, 0.65 + r(6) * 0.85 + (t === 'rocher' && r(8) > 0.9 ? 1.6 : 0), r(7) * 6.28, 0.82 + r(9) * 0.36]);
    }
    return out;
  }
  replanter() {
    const o = new T.Object3D(), c = new T.Color(), n = {}; for (const t of TYPES) n[t] = 0; this.px = this.ox; this.pz = this.oz; this.py = this.oy;
    const l = [...this.tuiles.values()].filter((m) => m.userData.decor).sort((a, b) => this.dist(a) - this.dist(b));
    for (const m of l) { if (this.dist(m) > (this.q.mobile ? 620 : 1050)) break; for (const [t, x, y, z, e, r, k] of m.userData.decor) { const d = this.decor[t]; if (n[t] >= d.instanceMatrix.count) continue; o.position.set(x - this.px, y - this.py, z - this.pz); o.rotation.y = r; o.scale.setScalar(e); o.updateMatrix(); d.setMatrixAt(n[t], o.matrix); d.setColorAt(n[t]++, c.setRGB(k, k, k * 0.97)); } }
    for (const t of TYPES) { const d = this.decor[t]; d.count = n[t]; d.instanceMatrix.needsUpdate = true; if (d.instanceColor) d.instanceColor.needsUpdate = true; }
  }
  dist(m) { return Math.hypot(m.userData.x + TUILE / 2 - this.ox, m.userData.z + TUILE / 2 - this.oz); }

  // ---- Route ----
  ruban(n) {
    const R = this.route, NB = 50, a = n * NB, b = Math.min(R.N - 1, a + NB); if (a >= R.N - 1 || a < 0) return null;
    const prof = [[-1, 5.2, -0.75], [-1, 2.1, 0.2], [-1, 0.9, 0.12], [-1, 0, 0], [-0.5, 0, -0.01], [0, 0, 0.03], [0.5, 0, -0.01], [1, 0, 0], [1, 0.9, 0.12], [1, 2.1, 0.2], [1, 5.2, -0.75]], w = prof.length, P = [], K = [], U = [], I = [[], []], x0 = R.X[a], z0 = R.Z[a], y0 = R.Y[a], m = {};
    for (let i = a; i <= b; i++) {
      const c = [0, 0, 0]; let np = 0; for (let k = Math.max(0, i - 3); k <= Math.min(R.N - 1, i + 3); k++) if ((R.SF[k] === 5) === (R.SF[i] === 5)) { np++; for (let e = 0; e < 3; e++) c[e] += COUL_ROUTE[R.SF[k]][e]; }
      const sx = -Math.sin(R.TH[i]), sz = Math.cos(R.TH[i]); melange(R, R.X[i], m); const S = SOL[m.b], S2 = SOL[m.b2], ai = this.aire(i) > 5;
      prof.forEach(([u, e, y], j) => { const d = u * R.HW[i] + Math.sign(u) * e, bord = clamp(e / 2.1, 0, 1), f = i % 2 ? 1 : 0.985; P.push(R.X[i] - x0 + sx * d, R.Y[i] - y0 + (ai && e > 0 ? -0.03 * e : y), R.Z[i] - z0 + sz * d); for (let q = 0; q < 3; q++) { const px_ = R.X[i] + sx * d, pz_ = R.Z[i] + sz * d, va = clamp(0.5 + 0.55 * noise2(px_ / 70, pz_ / 70, 91) + 0.25 * noise2(px_ / 13, pz_ / 13, 92), 0, 1); K.push(lerp((c[q] / np) * 1.25 * f, lerp(lerp(S[0][q], S[1][q], va), lerp(S2[0][q], S2[1][q], va), m.t) * 1.38, bord)); } U.push(0.5 + (u * 0.5 * (e ? 1 + e / 40 : 1)) * 0.985, (i * STEP) / 9); });
      if (i < b) { const g = R.SF[i] === 5 ? 1 : 0; for (let j = 0; j < w - 1; j++) { const q = (i - a) * w + j; I[g].push(q, q + 1, q + w, q + 1, q + w + 1, q + w); } }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex([...I[0], ...I[1]]); g.addGroup(0, I[0].length, 0); g.addGroup(I[0].length, I[1].length, 1); g.computeVertexNormals();
    const mesh = new T.Mesh(g, this.mRoute); mesh.receiveShadow = true; mesh.userData = { x: x0, y: y0, z: z0 }; this.g.add(mesh); return mesh;
  }

  // ---- Ouvrages : arches, bivouacs, balises, public ----
  objets() {
    const box = (x, y, z) => new T.BoxGeometry(x, y, z), std = (o = {}) => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...o });
    const tente = fusion([[new T.ConeGeometry(3.4, 1.7, 4, 1), '#efe7d6', M4(0, 3, 0, 0, 0.785)], [box(4.7, 2.3, 4.7), '#ded3bd', M4(0, 1.15, 0)], [box(1.6, 1.9, 0.1), '#40505a', M4(0, 0.95, 2.36)]]);
    const camion = fusion([[box(2.5, 2.6, 6.4), '#e8e4da', M4(0, 2.2, -0.9)], [box(2.52, 0.5, 6.42), '#ff5a1f', M4(0, 1.6, -0.9)], [box(2.4, 2, 1.8), '#29414c', M4(0, 1.75, 3.4)], ...[-3, -1.6, 3.2].flatMap((z) => [-1.1, 1.1].map((x) => [new T.CylinderGeometry(0.52, 0.52, 0.35, 12), '#1a1a1a', M4(x, 0.52, z, 0, 0, Math.PI / 2)]))]);
    const perso = fusion([[new T.CapsuleGeometry(0.22, 0.65, 3, 7), '#ffffff', M4(0, 1.05, 0)], [new T.SphereGeometry(0.15, 8, 6), '#b98762', M4(0, 1.72, 0)], [box(0.3, 0.75, 0.2), '#35404a', M4(0, 0.38, 0)]]);
    const balise = fusion([[box(0.08, 1.1, 0.08), '#ddd', M4(0, 0.55, 0)], [box(0.09, 0.22, 0.34), '#ff5a1f', M4(0, 0.98, 0)]]), fleche = fusion([[box(0.09, 1.3, 0.09), '#666', M4(0, 0.65, 0)], [box(0.07, 0.62, 1.25), '#f6f2e6', M4(0, 1.3, 0)], [box(0.08, 0.13, 0.62), '#d8351b', M4(0.01, 1.43, 0.12, 0.7)], [box(0.08, 0.13, 0.62), '#d8351b', M4(0.01, 1.17, 0.12, -0.7)]]);
    this.modeles = { tente, camion, perso, balise, fleche, mat: std() };
    this.lieux = [{ s: 25, k: 'arche', t: 'DÉPART' }, { s: this.route.total - 12, k: 'arche', t: 'ARRIVÉE' }, ...this.route.secteurs.slice(1).map((q) => ({ s: q.s0, k: this.route.bivouacs.some((b) => b.secteur === q.i) ? 'bivouac' : 'arche', t: this.route.bivouacs.some((b) => b.secteur === q.i) ? q.nom.toUpperCase() : `PASSAGE ${q.i}` }))];
    this.lieux.forEach((l) => (l.i = clamp(Math.round(l.s / STEP), 0, this.route.N - 1))); this.poses = new Map();
  }
  instances(geo, liste, coul, base) { const m = new T.InstancedMesh(geo, this.modeles.mat, liste.length), o = new T.Object3D(), c = new T.Color(); liste.forEach(([x, y, z, r, e = 1, k], i) => { o.position.set(x - base.x, y - base.y, z - base.z); o.rotation.y = r; o.scale.setScalar(e); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(k ?? coul ?? '#fff')); }); m.castShadow = true; m.frustumCulled = false; return m; }
  point(i, av, d) { const R = this.route, j = clamp(i + Math.round(av / STEP), 0, R.N - 1); const x = R.X[j] - Math.sin(R.TH[j]) * d, z = R.Z[j] + Math.cos(R.TH[j]) * d; return [x, this.hauteur(x, z), z, -R.TH[j]]; }
  poser(l) {
    const R = this.route, i = l.i, base = { x: R.X[i], y: R.Y[i], z: R.Z[i] }, g = new T.Group(); g.userData = base;
    const L = R.HW[i] * 2 + 7, coul = l.k === 'bivouac' ? '#1f6f8b' : '#ff5a1f', arche = new T.Group(), mat = new T.MeshStandardMaterial({ color: coul, roughness: 0.6 }), tex = toile(1024, 128, (x, w, hh) => { x.fillStyle = coul; x.fillRect(0, 0, w, hh); x.fillStyle = '#fff'; x.font = 'italic 800 84px "Arial Narrow",Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(l.t, w / 2, 68, w - 60); });
    for (const c of [-1, 1]) { const p = new T.Mesh(new T.CylinderGeometry(0.55, 0.7, 7, 12), mat); p.position.set(0, 3.2, (c * L) / 2); p.castShadow = true; arche.add(p); }
    const pan = new T.Mesh(new T.BoxGeometry(0.9, 1.5, L + 1.2), [new T.MeshStandardMaterial({ map: tex }), new T.MeshStandardMaterial({ map: tex }), mat, mat, mat, mat]); pan.position.y = 6.6; pan.castShadow = true; arche.add(pan); arche.rotation.y = -R.TH[i]; g.add(arche);
    const pub = [], K = ['#e4572e', '#2f7fb8', '#f2c14e', '#f3f0e6', '#5aa469', '#7a4f9a', '#28323a'], r = (k) => hash2(i, k, 31), nb = l.k === 'bivouac' ? 60 : l.t[0] === 'P' ? 26 : 90;
    for (let k = 0; k < nb; k++) { const c = r(k) < 0.5 || l.k === 'bivouac' ? -1 : 1, p = this.point(i, (r(k + 200) - 0.5) * 70, c * (R.HW[i] + 3.6 + r(k + 400) * 4)); pub.push([p[0], p[1], p[2], r(k + 600) * 6, 0.92 + r(k + 700) * 0.16, K[Math.floor(r(k + 800) * 7)]]); }
    g.add(this.instances(this.modeles.perso, pub, null, base));
    if (l.k === 'bivouac') { const te = [], ca = [], gens = []; for (let k = 0; k < 14; k++) { const av = -110 + k * 16; const p = this.point(i, av, R.HW[i] + 12.5); te.push([p[0], p[1], p[2], p[3] + Math.PI, 1]); if (k % 2) { const q = this.point(i, av, R.HW[i] + 21); ca.push([q[0], q[1], q[2], q[3] + 0.2, 1]); } for (let e = 0; e < 2; e++) { const q = this.point(i, av + 3 + e * 3, R.HW[i] + 8 + e); gens.push([q[0], q[1], q[2], r(k + e), 1, '#ff8a4c']); } } g.add(this.instances(this.modeles.tente, te, null, base), this.instances(this.modeles.camion, ca, null, base), this.instances(this.modeles.perso, gens, null, base)); }
    this.g.add(g); return g;
  }
  baliser(n) { // balises et panneaux de virage par tranche de 250 m
    const R = this.route, a = n * 50, b = Math.min(R.N - 1, a + 50); if (a < 0 || a >= R.N) return null; const base = { x: R.X[a], y: R.Y[a], z: R.Z[a] }, B = [], F = [];
    for (let i = a; i < b; i += 10) for (const c of [-1, 1]) { const p = this.point(i, 0, c * (R.HW[i] + 1.7)); B.push([p[0], R.Y[i] + 0.12, p[2], p[3]]); }
    for (let i = a; i < b; i += 2) if (Math.abs(R.K[i]) > 0.021 && !this.aire(i)) { const c = -Math.sign(R.K[i]), p = this.point(i, 0, c * (R.HW[i] + 2.2)); F.push([p[0], R.Y[i] + 0.1, p[2], c < 0 ? p[3] : p[3] + Math.PI]); }
    const g = new T.Group(); g.userData = base; g.add(this.instances(this.modeles.balise, B, null, base)); if (F.length) g.add(this.instances(this.modeles.fleche, F, null, base)); this.g.add(g); return g;
  }

  // ---- Ciel et lumière ----
  ciel() {
    this.uC = { haut: { value: new T.Color() }, bas: { value: new T.Color() }, soleil: { value: new T.Vector3(0, 1, 0) }, halo: { value: new T.Color() }, nuit: { value: 0 }, nuages: { value: 0.3 }, temps: { value: 0 } };
    this.dome = new T.Mesh(new T.SphereGeometry(17000, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: this.uC, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 haut,bas,soleil,halo;uniform float nuit,nuages,temps;varying vec3 d;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){return .5*n(p)+.25*n(p*2.1)+.15*n(p*4.3)+.1*n(p*8.7);}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(bas,haut,pow(y,.48));float s=max(dot(v,soleil),0.);c+=halo*(pow(s,8.)*.35+pow(s,60.)*.5)*(1.-nuages*.6);c+=vec3(1.,.93,.8)*smoothstep(.9994,.9998,s)*3.*(1.-nuages)*(1.-nuit);
      if(v.y>.015){vec2 p=v.xz/(v.y+.12)*1.4+temps*.004;float k=smoothstep(.78-nuages*.5,1.02-nuages*.42,fb(p)+.12);c=mix(c,mix(bas*1.18,haut*.5+bas*.55,k*.6),k*smoothstep(.015,.16,v.y)*.85);
      vec3 g=floor(v*190.);float e=h(g.xy+g.z*17.);c+=nuit*(1.-k)*step(.9975,e)*vec3(.8,.85,1.)*(e-.9975)*330.*smoothstep(.05,.3,v.y);}
      gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    this.dome.frustumCulled = false; this.scene.add(this.dome);
    this.soleil = new T.DirectionalLight('#fff', 3); this.soleil.castShadow = this.q.ombres; const sh = this.soleil.shadow; sh.mapSize.setScalar(this.q.mobile ? 1024 : 2048); const e = this.q.mobile ? 38 : 60; Object.assign(sh.camera, { left: -e, right: e, top: e, bottom: -e, near: 10, far: 420 }); sh.bias = -0.0006; sh.normalBias = 0.06;
    this.hemi = new T.HemisphereLight('#bcd', '#876', 1); this.g.add(this.soleil, this.soleil.target, this.hemi); this.scene.fog = new T.FogExp2('#ccc', 0.0002);
  }
  lumiere(m, dt) {
    const jour = 1 - m.nuit, bas = clamp(1 - Math.abs(m.soleil - 0.08) / 0.34, 0, 1), couv = clamp(m.nuages * 0.55 + m.pluie * 0.5, 0, 1), mix = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
    const haut = mix('#0a1430', '#2f72b8', jour).lerp(new T.Color('#41527c'), bas * 0.4).lerp(mix('#0a0d14', '#7e8d97', jour), couv * 0.75), hor = mix('#24345a', '#bcd2dc', jour).lerp(new T.Color('#f0a066'), bas * 0.75).lerp(mix('#10141b', '#a4abae', jour), couv * 0.75);
    const U = this.uC; U.haut.value.copy(haut); U.bas.value.copy(hor); U.nuit.value = m.nuit; U.nuages.value = couv; U.temps.value += dt; U.halo.value.set(bas > 0.3 ? '#ff9a50' : '#ffe2b0').multiplyScalar(jour);
    const az = ((m.heure - 6) / 14) * Math.PI, el = Math.max(0.09, m.soleil * 1.05), dir = new T.Vector3(Math.cos(az), 0, 0.55); if (m.nuit > 0.9) dir.set(-0.4, 0, 0.7); dir.normalize().multiplyScalar(Math.cos(Math.asin(Math.min(0.97, m.nuit > 0.9 ? 0.6 : el)))); dir.y = m.nuit > 0.9 ? 0.6 : Math.min(0.97, el); dir.normalize();
    U.soleil.value.copy(new T.Vector3(dir.x, m.nuit > 0.9 ? -1 : m.soleil * 1.05, dir.z).normalize());
    this.soleil.position.copy(dir).multiplyScalar(200).add(this.soleil.target.position); this.soleil.color.copy(mix('#7f9bd8', '#fff1dc', jour)).lerp(new T.Color('#ff9f58'), bas * jour * 0.65); this.soleil.intensity = lerp(1.15, 3.1, jour) * (1 - couv * 0.72);
    this.hemi.color.copy(hor).lerp(haut, 0.35); this.hemi.groundColor.copy(mix('#1d2230', '#8d7354', jour)); this.hemi.intensity = lerp(2.6, 1.5, jour) * (1 + couv * 0.35);
    this.scene.fog.color.copy(hor); this.scene.fog.density = lerp(0.00013, 0.0011, m.pluie); this.scene.background = null; this.humide = m.humide; for (const x of this.mRoute) { x.color.setScalar(1 - 0.32 * m.humide); } this.mRoute[1].roughness = 0.88 - 0.5 * m.humide;
  }

  // ---- Mise à jour autour du point regardé ----
  maj(x, y, z, i, immediat) {
    this.ox = x; this.oy = y; this.oz = z; const Q = []; const cx = Math.floor(x / TUILE), cz = Math.floor(z / TUILE), r = Math.ceil(RAYON / TUILE);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const d = Math.hypot(a, b) * TUILE; if (d > RAYON) continue; const k = `${cx + a},${cz + b}`; if (!this.tuiles.has(k)) Q.push([d, () => { this.tuiles.set(k, this.tuile(cx + a, cz + b, TUILE, false)); this.sale = true; }]); }
    const lx = Math.floor(x / LOIN), lz = Math.floor(z / LOIN), lr = Math.ceil(RLOIN / LOIN); for (let a = -lr; a <= lr; a++) for (let b = -lr; b <= lr; b++) { const d = Math.hypot(a, b) * LOIN; if (d > RLOIN) continue; const k = `${lx + a},${lz + b}`; if (!this.loin.has(k)) Q.push([300 + d / 6, () => this.loin.set(k, this.tuile(lx + a, lz + b, LOIN, true))]); }
    const n = Math.floor(i / 50); for (let a = -8; a <= 8; a++) { const k = n + a; if (k < 0 || k * 50 >= this.route.N - 1 || this.rubans.has(k)) continue; Q.push([Math.abs(a) * 120, () => this.rubans.set(k, [this.ruban(k), Math.abs(a) <= 5 ? this.baliser(k) : null])]); }
    for (const [k, v] of this.rubans) { if (Math.abs(k - n) > 10) { this.oter(v[0]); this.oter(v[1]); this.rubans.delete(k); } else if (!v[1] && Math.abs(k - n) <= 4) v[1] = this.baliser(k); }
    for (const l of this.lieux) { const d = Math.abs(l.i - i) * STEP; if (d < 1700 && !this.poses.has(l)) Q.push([d, () => this.poses.set(l, this.poser(l))]); else if (d > 2300 && this.poses.has(l)) { this.oter(this.poses.get(l)); this.poses.delete(l); } }
    Q.sort((a, b) => a[0] - b[0]); const fin = performance.now() + (immediat ? 900 : 7); for (const [, f] of Q) { f(); if (performance.now() > fin) break; }
    for (const [M, lim, t] of [[this.tuiles, RAYON + 500, TUILE], [this.loin, RLOIN + 4000, LOIN]]) for (const [k, m] of M) if (Math.hypot(m.userData.x + t / 2 - x, m.userData.z + t / 2 - z) > lim) { this.oter(m); M.delete(k); this.sale = true; }
    if (this.sale && (!this.tPlante || performance.now() - this.tPlante > 400 || immediat)) { this.sale = false; this.tPlante = performance.now(); this.replanter(); }
    const pos = (o) => o?.position.set(o.userData.x - x, o.userData.y - y, o.userData.z - z);
    for (const m of this.tuiles.values()) pos(m); for (const m of this.loin.values()) pos(m); for (const v of this.rubans.values()) { pos(v[0]); pos(v[1]); } for (const g of this.poses.values()) pos(g);
    if (this.px !== undefined) for (const t of TYPES) this.decor[t].position.set(this.px - x, this.py - y, this.pz - z);
    return Q.length;
  }
  oter(o) { if (!o) return; this.g.remove(o); const garde = Object.values(this.modeles); o.traverse((m) => { if (m.geometry && !garde.includes(m.geometry)) m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); if (m.material && m.material !== this.modeles.mat && !this.mRoute.includes(m.material) && m.material !== this.mSol && m.material !== this.mLoin) for (const x of [m.material].flat()) if (!this.mRoute.includes(x)) { x.map?.dispose(); x.dispose(); } }); }
}
