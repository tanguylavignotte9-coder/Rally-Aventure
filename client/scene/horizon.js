// Grandes silhouettes au loin, propres à chaque région : mesas, crêtes, grandes dunes, dômes de granit, collines boisées.
// Pur décor : toujours à bonne distance de la route, sans effet sur le tracé ni sur la conduite.
import * as T from 'three';
import { BIOMES, baseHeight, melange } from '/shared/route.js';
import { hash2, noise2, clamp, lerp, smooth } from '/shared/rng.js';
import { C } from './formes.js';
import { eclairer } from './eclairage.js';

/** Par région : [forme, fréquence, largeur en m, hauteur en m, distance minimale de la route en m]. */
const RELIEFS = {
  dunes: [['dune', 0.8, 1000, 290, 500]], piste: [['mesa', 0.42, 460, 330, 700], ['dome', 0.2, 380, 230, 600]], rocaille: [['mesa', 0.6, 520, 430, 600], ['aiguille', 0.22, 150, 340, 600]],
  montagne: [['pic', 0.7, 1500, 1050, 1700]], oued: [['mesa', 0.68, 640, 330, 600], ['aiguille', 0.14, 130, 290, 600]], chott: [['pic', 0.3, 1500, 900, 3600], ['mesa', 0.18, 700, 260, 2400]],
  savane: [['dome', 0.42, 380, 330, 700], ['pic', 0.16, 1700, 1150, 3600]], foret: [['colline', 0.72, 900, 340, 700]], plaine: [['colline', 0.55, 1100, 280, 900], ['pic', 0.2, 1500, 1000, 3800]],
};
const TEINTES = { dunes: ['#d99c55', '#eab873'], piste: ['#a5764f', '#c49a6c'], rocaille: ['#8a4f38', '#b9775a'], montagne: ['#6f6a5e', '#9a9384'], oued: ['#97532f', '#c58050'], chott: ['#8d7f78', '#b0a196'], savane: ['#86705c', '#a98f74'], foret: ['#33502f', '#4c6b3b'], plaine: ['#5d7440', '#7f9152'] };
const CASE = 1350, PORTEE = 9500;

/** Volume de révolution irrégulier : profil [rayon, hauteur], relief(angle, hauteur) déforme le rayon, teinte(hauteur, bruit) donne la clarté. */
function volume(profil, seg, relief, teinte, ecr = 1, fin = 1) {
  if (fin > 1) profil = profil.flatMap((p, k) => (k ? Array.from({ length: fin }, (_, q) => { const a = profil[k - 1], t = (q + 1) / fin; return [lerp(a[0], p[0], t) * (1 + 0.025 * (hash2(k, q, 2) - 0.5) * (t < 1 ? 1 : 0)), lerp(a[1], p[1], t)]; }) : [p]));
  const P = [], K = [], I = []; profil.forEach(([r, y], j) => { for (let i = 0; i <= seg; i++) { const a = ((i % seg) / seg) * 6.28318, d = relief(a, y, j), h = y + (j === profil.length - 1 ? 0 : 0.05 * (hash2(i % seg, j, 6) - 0.5)); P.push(Math.cos(a) * r * d, h, Math.sin(a) * r * d * ecr); const t = teinte(h, hash2(i % seg, j, 9)); K.push(...(Array.isArray(t) ? t : [t, t, t])); } });
  const w = seg + 1; for (let j = 0; j < profil.length - 1; j++) for (let i = 0; i < seg; i++) { const q = j * w + i; I.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3)); g.setIndex(I); const n = g.toNonIndexed(); n.computeVertexNormals(); return n;
}
const lobe = (a, s, k) => 1 + k * (0.5 * Math.sin(a * 2 + s) + 0.3 * Math.sin(a * 3 + s * 2.3) + 0.2 * Math.sin(a * 7 + s * 5));
function formes() {
  const strate = (h, n) => (0.86 + 0.16 * Math.sin(h * 34) + 0.05 * n) * (h > 0.97 ? 1.14 : 1), neige = (b) => (h, n) => (h > b + 0.16 * n ? [1.9, 2, 2.15] : 0.8 + 0.3 * n);
  return {
    mesa: [0, 1, 2].map((s) => volume([[1.75, -0.4], [1.3, 0.06], [1.02, 0.3], [0.95, 0.52], [0.9, 0.55], [0.86, 0.94], [0.8, 1], [0, 1.01]], 44, (a, y) => lobe(a, s * 2 + 1, 0.41) * (1 + 0.07 * hash2(Math.round(a * 9), s, 3)), strate, 0.7, 3)),
    aiguille: [0, 1].map((s) => volume([[1.9, -0.3], [1.1, 0.12], [0.62, 0.4], [0.5, 0.62], [0.56, 0.7], [0.42, 0.92], [0, 1]], 14, (a) => lobe(a, s * 3 + 2, 0.4), strate, 1, 3)),
    dome: [0, 1].map((s) => volume([[1.5, -0.4], [1.12, 0], [1.02, 0.3], [0.88, 0.58], [0.66, 0.8], [0.36, 0.95], [0, 1]], 18, (a) => lobe(a, s * 4 + 1, 0.34), (h, n) => 0.88 + 0.22 * n, 0.8)),
    pic: [0, 1, 2].map((s) => volume([[1.6, -0.3], [1.15, 0.04], [0.8, 0.24], [0.55, 0.45], [0.34, 0.66], [0.15, 0.86], [0, 1]], 22, (a, y) => lobe(a, s * 2 + 3, 0.5) * (1 + 0.24 * (Math.round((a / 6.28318) * 22) % 2 ? 1 : -1) * (1 - y)), neige(0.52), 0.6)),
    colline: [0, 1].map((s) => volume([[1.5, -0.4], [1.2, 0.02], [0.95, 0.3], [0.66, 0.65], [0.35, 0.9], [0, 1]], 24, (a) => lobe(a, s * 2 + 1, 0.4), (h, n) => 0.72 + 0.5 * n, 0.65)),
    dune: [0, 1].map((s) => { const n = 26, m = 12, P = [], K = [], I = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const u = i / n, v = j / m, cr = 0.42 + 0.13 * Math.sin(u * 7 + s * 2), h = Math.sin(Math.PI * u) ** 0.8 * (0.72 + 0.28 * Math.sin(u * 9 + s * 3)), f = v < cr ? (v / cr) ** 1.25 : 1 - smooth(0, 1, (v - cr) / (1 - cr)) ** 0.75; P.push((u - 0.5) * 3, h * f - 0.12, (v - 0.5) * 1.35 + 0.15 * Math.sin(u * 5)); const t = v > cr ? 0.9 : 1.04; K.push(t, t, t); if (i < n && j < m) { const q = j * (n + 1) + i; I.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); return g; }),
  };
}
export class Horizon {
  constructor(route, g, leger) {
    this.route = route; this.g = g; this.portee = leger ? 7000 : PORTEE; this.o = {}; this.L = new Map();
    const net = eclairer(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })), doux = eclairer(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: T.DoubleSide })); this.mats = [net, doux];
    for (const [k, F] of Object.entries(formes())) this.o[k] = F.map((geo) => { const m = new T.InstancedMesh(geo, k === 'dune' || k === 'colline' ? doux : net, 46); m.count = 0; m.frustumCulled = false; m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(46 * 3), 3); g.add(m); return m; });
  }
  /** Relief éventuel d'une case de la grille, toujours le même pour un parcours donné. */
  relief(a, b) {
    const R = this.route, r = (k) => hash2(a * 17 + 3, b * 29 + k, R.seed + 91), x = (a + 0.15 + 0.7 * r(1)) * CASE, z = (b + 0.15 + 0.7 * r(2)) * CASE, m = melange(R, x, {}), id = BIOMES[m.t > r(3) ? m.b2 : m.b].id; let u = r(4), L = null; for (const e of RELIEFS[id]) if ((u -= e[1]) < 0) { L = e; break; } if (!L) return null;
    const [forme, , l0, h0, dist] = L, l = l0 * (0.65 + 0.8 * r(5)), h = h0 * (0.6 + 0.75 * r(6)), d2 = (dist + l * 1.3) ** 2, X = R.X; let i = 0, j = R.N - 1, haut = -1e9; const x0 = x - Math.sqrt(d2), x1 = x + Math.sqrt(d2); while (i < j) { const c = (i + j) >> 1; if (X[c] < x0) i = c + 1; else j = c; }
    for (; i < R.N && X[i] < x1; i += 12) if ((X[i] - x) ** 2 + (R.Z[i] - z) ** 2 < d2) return null;
    // Assez haut pour dépasser des collines proches de la route
    for (let q = Math.max(0, i - 700); q < Math.min(R.N, i + 700); q += 50) haut = Math.max(haut, R.Y[q]);
    const [c0, c1] = TEINTES[id].map(C), t = r(7); return { forme, v: Math.floor(r(8) * 9), x, z, y: Math.max(baseHeight(R, x, z), Math.min(haut, baseHeight(R, x, z) + h * 0.35)) - 14, l, h, rot: forme === 'dune' ? 0.4 + 0.5 * (r(9) - 0.5) : r(9) * 6.28, c: c0.map((q, k) => lerp(q, c1[k], t)) };
  }
  placer(ox, oy, oz) {
    const n = Math.ceil(this.portee / CASE), cx = Math.floor(ox / CASE), cz = Math.floor(oz / CASE); this.bx = ox; this.by = oy; this.bz = oz; const o = new T.Object3D(); for (const F of Object.values(this.o)) for (const m of F) m.count = 0;
    for (let a = cx - n; a <= cx + n; a++) for (let b = cz - n; b <= cz + n; b++) {
      const k = `${a},${b}`; if (!this.L.has(k)) this.L.set(k, this.relief(a, b)); const e = this.L.get(k); if (!e || Math.hypot(e.x - ox, e.z - oz) > this.portee) continue;
      const F = this.o[e.forme], m = F[e.v % F.length]; if (m.count >= 46) continue; o.position.set(e.x - ox, e.y - oy, e.z - oz); o.rotation.set(0, e.rot, 0); o.scale.set(e.l, e.h, e.l); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.instanceColor.setXYZ(m.count, ...e.c); m.count++;
    }
    for (const F of Object.values(this.o)) for (const m of F) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; } if (this.L.size > 900) this.L.clear();
  }
  maj(x, y, z) { if (this.bx === undefined || Math.hypot(x - this.bx, z - this.bz) > 700) this.placer(x, y, z); for (const F of Object.values(this.o)) for (const m of F) m.position.set(this.bx - x, this.by - y, this.bz - z); }
}
/** Ombres portées des arbres et rochers hors de portée des vraies ombres : une tache étirée à l'opposé du soleil, qui suit la pente. */
const TAILLES = { sapin: [1.6, 7], epicea: [1.4, 9], feuillu: [2, 5.6], bouleau: [1, 6.6], acacia: [2.9, 5], baobab: [3.4, 7.6], palmier: [2.4, 6.4], rocher: [1.2, 0.9], dalles: [1.4, 1], piton: [1.4, 3.4], buisson: [0.8, 0.8], termitiere: [0.7, 1.7], cactus: [0.5, 3], arbreMort: [0.5, 3] };
export class OmbresLointaines {
  constructor(g, max, bord) {
    this.max = max; this.n = 0; const geo = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(2, 2); geo.index = q.index; geo.setAttribute('position', q.attributes.position); this.a = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.b = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3); geo.setAttribute('lieu', this.a); geo.setAttribute('forme', this.b); this.geo = geo;
    this.u = { sol: { value: new T.Vector3(0, 1, 0) }, force: { value: 0 }, bord: { value: bord } };
    this.m = new T.Mesh(geo, new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: this.u, vertexShader: `attribute vec4 lieu;attribute vec3 forme;uniform vec3 sol;uniform float bord;varying vec2 p;varying float f;
      void main(){p=position.xy;vec2 d=-normalize(sol.xz),n=vec2(-d.y,d.x);float r=lieu.w,l=min(forme.x*length(sol.xz)/max(sol.y,.12),forme.x*4.)*.5;vec2 o=d*(l+position.x*(l+r))+n*position.y*r;vec3 q=lieu.xyz+vec3(o.x,.12+dot(o,forme.yz),o.y);vec4 w=modelMatrix*vec4(q,1.);float e=length(w.xz);f=smoothstep(bord*.85,bord*1.1,e)*smoothstep(620.,420.,e);w.y+=e*.0016;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: 'uniform float force;varying vec2 p;varying float f;void main(){float a=smoothstep(1.,.45,length(p))*force*f;if(a<.01)discard;gl_FragColor=vec4(.01,.015,.03,a);}' })); this.m.frustumCulled = false; this.m.renderOrder = 1; g.add(this.m);
  }
  vider() { this.n = 0; }
  poser(t, x, y, z, e, gx, gz) { const s = TAILLES[t]; if (!s || this.n >= this.max) return; this.a.setXYZW(this.n, x, y, z, s[0] * e); this.b.setXYZ(this.n, s[1] * e, gx, gz); this.n++; }
  fini() { this.geo.instanceCount = this.n; this.m.visible = this.n > 0; this.a.needsUpdate = this.b.needsUpdate = true; }
}
