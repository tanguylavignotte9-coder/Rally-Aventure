// Poussière, projections et pluie.
import * as T from 'three';
const DUST = ['#dcb27a', '#b9a68a', '#a3907f', '#b57a52', '#ded5c0', '#8f8c88'].map((c) => new T.Color(c));

export class Poussiere {
  constructor(scene, n) {
    this.n = n; this.k = 0; this.p = new Float64Array(n * 3); this.v = new Float32Array(n * 3); this.vie = new Float32Array(n); this.dur = new Float32Array(n).fill(1); this.t0 = new Float32Array(n);
    const g = new T.BufferGeometry(); this.aP = new T.BufferAttribute(new Float32Array(n * 3), 3); this.aC = new T.BufferAttribute(new Float32Array(n * 4), 4); this.aT = new T.BufferAttribute(new Float32Array(n), 1); g.setAttribute('position', this.aP); g.setAttribute('teinte', this.aC); g.setAttribute('taille', this.aT);
    this.u = { ech: { value: 1 }, lum: { value: new T.Color(1, 1, 1) } };
    this.m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: 'attribute vec4 teinte;attribute float taille;uniform float ech;varying vec4 c;void main(){c=teinte;vec4 q=modelViewMatrix*vec4(position,1.);gl_PointSize=min(taille*ech/max(-q.z,.5),900.);c.a*=smoothstep(1.,9.,-q.z);gl_Position=projectionMatrix*q;}', fragmentShader: 'uniform vec3 lum;varying vec4 c;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;float a=smoothstep(1.,.15,r+.12*sin(p.x*17.+c.a*9.)*sin(p.y*15.));if(a*c.a<.004)discard;gl_FragColor=vec4(c.rgb*lum*(.93+.2*(.5-gl_PointCoord.y)),a*c.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.m.frustumCulled = false; scene.add(this.m);
  }
  emettre(x, y, z, vx, vy, vz, taille, duree, surf, alpha) { const i = this.k; this.k = (this.k + 1) % this.n; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.vie[i] = this.dur[i] = duree; this.t0[i] = taille; const c = DUST[surf]; this.aC.setXYZW(i, c.r, c.g, c.b, alpha); (this.a0 ??= new Float32Array(this.n))[i] = alpha; }
  maj(dt, o, vent) {
    for (let i = 0; i < this.n; i++) { if (this.vie[i] <= 0) { if (this.aT.array[i]) this.aT.array[i] = 0; continue; } this.vie[i] -= dt; const j = i * 3, f = Math.exp(-1.6 * dt), u = 1 - Math.max(0, this.vie[i]) / this.dur[i]; this.v[j] = this.v[j] * f + vent * 2.2 * (1 - f); this.v[j + 1] *= f; this.v[j + 2] = this.v[j + 2] * f + vent * 1.3 * (1 - f); for (let k = 0; k < 3; k++) this.p[j + k] += this.v[j + k] * dt; this.aP.setXYZ(i, this.p[j] - o.x, this.p[j + 1] - o.y, this.p[j + 2] - o.z); this.aC.setW(i, this.a0[i] * Math.min(1, u * 9) * (1 - u) ** 1.35); this.aT.array[i] = this.t0[i] * (1 + 4.2 * Math.sqrt(u)); }
    this.aP.needsUpdate = this.aC.needsUpdate = this.aT.needsUpdate = true;
  }
  vider() { this.vie.fill(0); }
}
export class Pluie {
  constructor(scene) { const n = 1500, P = new Float32Array(n * 6); this.b = Array.from({ length: n }, () => [Math.random() * 50 - 25, Math.random() * 22, Math.random() * 50 - 25]); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); this.m = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#b9c8d2', transparent: true, opacity: 0.32, depthWrite: false })); this.m.frustumCulled = false; scene.add(this.m); this.t = 0; }
  maj(dt, cam, force) { this.m.visible = force > 0.05; if (!this.m.visible) return; this.t += dt * 17; const a = this.m.geometry.attributes.position, n = Math.floor(this.b.length * force); this.m.geometry.setDrawRange(0, n * 2); for (let i = 0; i < n; i++) { const [x, y, z] = this.b[i], X = cam.x + ((((x - cam.x) % 50) + 75) % 50) - 25, Z = cam.z + ((((z - cam.z) % 50) + 75) % 50) - 25, Y = cam.y - 9 + ((((y - this.t) % 22) + 22) % 22); a.setXYZ(i * 2, X, Y, Z); a.setXYZ(i * 2 + 1, X + 0.06, Y + 0.6, Z); } a.needsUpdate = true; }
}

/** Moteur synthétisé, coupé par défaut. */
export class Son {
  constructor() { const A = (this.a = new AudioContext()), g = (this.g = A.createGain()); g.gain.value = 0; const f = (this.f = A.createBiquadFilter()); f.type = 'lowpass'; f.connect(g); g.connect(A.destination); this.o = [1, 0.5, 1.51].map((k, i) => { const o = A.createOscillator(), v = A.createGain(); o.type = i === 1 ? 'square' : 'sawtooth'; v.gain.value = [0.3, 0.26, 0.1][i]; o.connect(v); v.connect(f); o.start(); return [o, k]; }); const b = A.createBuffer(1, A.sampleRate * 2, A.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = A.createBufferSource(); s.buffer = b; s.loop = true; const bf = A.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 650; bf.Q.value = 0.5; this.gr = A.createGain(); this.gr.gain.value = 0; s.connect(bf); bf.connect(this.gr); this.gr.connect(g); s.start(); }
  maj(p, dist) { const t = this.a.currentTime, v = p.v * 3.6, r = [0, 32, 58, 88, 122, 158, 400]; let k = 0; while (v > r[k + 1]) k++; const reg = v < 2 ? 0.16 : 0.42 + 0.55 * ((v - r[k]) / (r[k + 1] - r[k])); for (const [o, m] of this.o) o.frequency.setTargetAtTime((38 + 118 * reg) * m, t, 0.05); this.f.frequency.setTargetAtTime(280 + 1500 * p.gaz + 500 * reg, t, 0.06); this.g.gain.setTargetAtTime((0.24 * (0.35 + 0.65 * p.gaz)) / (1 + (dist / 24) ** 1.5), t, 0.08); this.gr.gain.setTargetAtTime(Math.min(1.1, p.v / 32), t, 0.1); }
  fermer() { this.a.close(); }
}
