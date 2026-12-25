// Poussière, projections et pluie.
import * as T from 'three';
/** Une couleur par surface, puis la fumée, de la vapeur à la fumée noire. */
export const FUMEE = 5;
const DUST = ['#dcb27a', '#b9a68a', '#a3907f', '#b57a52', '#ded5c0', '#8f8c88', '#d9dcdc', '#55524f', '#2a2725'].map((c) => new T.Color(c));

export class Poussiere {
  constructor(scene, n) {
    this.n = n; this.k = 0; this.p = new Float64Array(n * 3); this.v = new Float32Array(n * 3); this.vie = new Float32Array(n); this.dur = new Float32Array(n).fill(1); this.t0 = new Float32Array(n);
    const g = new T.BufferGeometry(); this.aP = new T.BufferAttribute(new Float32Array(n * 3), 3); this.aC = new T.BufferAttribute(new Float32Array(n * 4), 4); this.aT = new T.BufferAttribute(new Float32Array(n), 1); g.setAttribute('position', this.aP); g.setAttribute('teinte', this.aC); g.setAttribute('taille', this.aT);
    this.u = { ech: { value: 1 }, lum: { value: new T.Color(1, 1, 1) } };
    this.m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'attribute vec4 teinte;attribute float taille;uniform float ech;varying vec4 c;void main(){c=teinte;vec4 q=modelViewMatrix*vec4(position,1.);gl_PointSize=min(taille*ech/max(-q.z,.5),900.);c.a*=smoothstep(1.,9.,-q.z);gl_Position=projectionMatrix*q;}', fragmentShader: 'uniform vec3 lum;varying vec4 c;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;float a=smoothstep(1.,.15,r+.12*sin(p.x*17.+c.a*9.)*sin(p.y*15.));if(a*c.a<.004)discard;gl_FragColor=vec4(c.rgb*lum*(.93+.2*(.5-gl_PointCoord.y)),a*c.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.m.frustumCulled = false; scene.add(this.m);
  }
  emettre(x, y, z, vx, vy, vz, taille, duree, surf, alpha) { const i = this.k; this.k = (this.k + 1) % this.n; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.vie[i] = this.dur[i] = duree; this.t0[i] = taille; const c = DUST[surf]; this.aC.setXYZW(i, c.r, c.g, c.b, alpha); (this.a0 ??= new Float32Array(this.n))[i] = alpha; }
  maj(dt, o, ventX, ventZ) {
    for (let i = 0; i < this.n; i++) { if (this.vie[i] <= 0) { if (this.aT.array[i]) this.aT.array[i] = 0; continue; } this.vie[i] -= dt; const j = i * 3, f = Math.exp(-1.6 * dt), u = 1 - Math.max(0, this.vie[i]) / this.dur[i]; this.v[j] = this.v[j] * f + ventX * 2.2 * (1 - f); this.v[j + 1] *= f; this.v[j + 2] = this.v[j + 2] * f + ventZ * 2.2 * (1 - f); for (let k = 0; k < 3; k++) this.p[j + k] += this.v[j + k] * dt; this.aP.setXYZ(i, this.p[j] - o.x, this.p[j + 1] - o.y, this.p[j + 2] - o.z); this.aC.setW(i, this.a0[i] * Math.min(1, u * 9) * (1 - u) ** 1.35); this.aT.array[i] = this.t0[i] * (1 + 4.2 * Math.sqrt(u)); }
    this.aP.needsUpdate = this.aC.needsUpdate = this.aT.needsUpdate = true;
  }
  vider() { this.vie.fill(0); }
}
/** Traces de pneus au sol : discrètes en ligne, marquées en glisse. Anneau de segments, relatif à une base qui suit la caméra. */
export class Traces {
  constructor(scene, n) {
    this.n = n; this.k = 0; this.b = null; const g = new T.BufferGeometry(), I = new Uint16Array(n * 6); for (let i = 0; i < n; i++) I.set([0, 1, 2, 1, 3, 2].map((q) => q + i * 4), i * 6);
    this.P = new T.BufferAttribute(new Float32Array(n * 12), 3); this.C = new T.BufferAttribute(new Float32Array(n * 16), 4); g.setAttribute('position', this.P); g.setAttribute('color', this.C); g.setIndex(new T.BufferAttribute(I, 1));
    this.m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); this.m.frustumCulled = false; this.m.renderOrder = 2; scene.add(this.m);
  }
  rouler(v, q, surf, hum, haut, O) {
    if (!this.b || Math.hypot(O.x - this.b.x, O.z - this.b.z) > 1500) { this.b = { ...O }; this.P.array.fill(0); this.P.needsUpdate = true; }
    const t = (v.tr ??= { s: -1, r: [null, null] }); if (Math.abs(q.s - t.s) < 0.7) return; const saut = q.s < t.s || q.s - t.s > 8; t.s = q.s;
    const fx = Math.cos(q.psi), fz = Math.sin(q.psi), dir = q.psi - q.ec, gl = Math.min(1, Math.max(0, q.glisse - 0.07) * 4), a = surf === 5 ? 0.55 * gl * (1 - hum) + (q.frein > 0.7 ? 0.12 : 0) : Math.min(0.36, 0.08 + 0.24 * gl + 0.05 * hum), l = 0.11 + (surf === 5 ? 0 : 0.1 * gl);
    for (const k of [0, 1]) {
      const c = k ? 0.78 : -0.78, x = q.x - fx * 1.3 - fz * c, z = q.z - fz * 1.3 + fx * c, dx = x - q.x, dz = z - q.z, ds = dx * Math.cos(dir) + dz * Math.sin(dir), dd = -dx * Math.sin(dir) + dz * Math.cos(dir), y = haut(q.s + ds, q.d + dd) + q.sols[2 + k] + (q.y - haut(q.s, q.d)) + 0.02, nx = -Math.sin(dir) * l, nz = Math.cos(dir) * l;
      const n = [x - nx - this.b.x, y - this.b.y, z - nz - this.b.z, x + nx - this.b.x, y - this.b.y, z + nz - this.b.z, a], p = t.r[k]; t.r[k] = n; if (!p || saut || p.b !== this.b) { n.b = this.b; continue; } n.b = this.b; if (a < 0.02 && p[6] < 0.02) continue;
      const i = this.k; this.k = (this.k + 1) % this.n; this.P.array.set([...p.slice(0, 6), ...n.slice(0, 6)], i * 12); const e = surf === 5 ? 0.012 : 0.05; for (let j = 0; j < 4; j++) this.C.array.set([e * 1.3, e, e * 0.7, j < 2 ? p[6] : a], i * 16 + j * 4); this.sale = true;
    }
  }
  maj(O) { if (!this.b) return; this.m.position.set(this.b.x - O.x, this.b.y - O.y, this.b.z - O.z); if (this.sale) { this.P.needsUpdate = this.C.needsUpdate = true; this.sale = false; } }
}
export class Pluie {
  constructor(scene) { const n = 1500, P = new Float32Array(n * 6); this.b = Array.from({ length: n }, () => [Math.random() * 50 - 25, Math.random() * 22, Math.random() * 50 - 25]); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); this.m = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#b9c8d2', transparent: true, opacity: 0.32, depthWrite: false })); this.m.frustumCulled = false; scene.add(this.m); this.t = 0; }
  maj(dt, cam, force, vent = 0.3) { this.m.visible = force > 0.05; if (!this.m.visible) return; this.t += dt * 17; const a = this.m.geometry.attributes.position, n = Math.floor(this.b.length * force); this.m.geometry.setDrawRange(0, n * 2); for (let i = 0; i < n; i++) { const [x, y, z] = this.b[i], X = cam.x + ((((x - cam.x) % 50) + 75) % 50) - 25, Z = cam.z + ((((z - cam.z) % 50) + 75) % 50) - 25, Y = cam.y - 9 + ((((y - this.t) % 22) + 22) % 22); a.setXYZ(i * 2, X, Y, Z); a.setXYZ(i * 2 + 1, X - 0.4 * vent, Y + 0.6, Z); } a.needsUpdate = true; }
}

/** Moteur synthétisé, coupé par défaut. */
export class Son {
  constructor() { const A = (this.a = new AudioContext()), g = (this.g = A.createGain()); g.gain.value = 0; const f = (this.f = A.createBiquadFilter()); f.type = 'lowpass'; f.connect(g); g.connect(A.destination); this.o = [1, 0.5, 1.51].map((k, i) => { const o = A.createOscillator(), v = A.createGain(); o.type = i === 1 ? 'square' : 'sawtooth'; v.gain.value = [0.3, 0.26, 0.1][i]; o.connect(v); v.connect(f); o.start(); return [o, k]; }); const b = A.createBuffer(1, A.sampleRate * 2, A.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = A.createBufferSource(); s.buffer = b; s.loop = true; const bf = A.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 650; bf.Q.value = 0.5; this.gr = A.createGain(); this.gr.gain.value = 0; s.connect(bf); bf.connect(this.gr); this.gr.connect(g); s.start(); }
  maj(p, dist) { const t = this.a.currentTime, v = p.v * 3.6, r = [0, 32, 58, 88, 122, 158, 400]; let k = 0; while (v > r[k + 1]) k++; const reg = v < 2 ? 0.16 : 0.42 + 0.55 * ((v - r[k]) / (r[k + 1] - r[k])); for (const [o, m] of this.o) o.frequency.setTargetAtTime((38 + 118 * reg) * m, t, 0.05); this.f.frequency.setTargetAtTime(280 + 1500 * p.gaz + 500 * reg, t, 0.06); this.g.gain.setTargetAtTime((0.24 * (0.35 + 0.65 * p.gaz)) / (1 + (dist / 24) ** 1.5), t, 0.08); this.gr.gain.setTargetAtTime(Math.min(1.1, p.v / 32), t, 0.1); }
  fermer() { this.a.close(); }
}
