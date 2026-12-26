// Poussière, projections et pluie.
import * as T from 'three';
import { FAISCEAU, U } from './eclairage.js';
/** Une couleur par surface, puis la fumée, de la vapeur à la fumée noire. */
export const FUMEE = 5;
/** Volume de pluie dessiné autour de la caméra, en mètres. */
const BOITE = [36, 20, 36];
const DUST = ['#dcb27a', '#b9a68a', '#a3907f', '#b57a52', '#ded5c0', '#8f8c88', '#d9dcdc', '#55524f', '#2a2725'].map((c) => new T.Color(c));

export class Poussiere {
  constructor(scene, n) {
    this.n = n; this.k = 0; this.p = new Float64Array(n * 3); this.v = new Float32Array(n * 3); this.vie = new Float32Array(n); this.dur = new Float32Array(n).fill(1); this.t0 = new Float32Array(n);
    const g = new T.BufferGeometry(); this.aP = new T.BufferAttribute(new Float32Array(n * 3), 3); this.aC = new T.BufferAttribute(new Float32Array(n * 4), 4); this.aT = new T.BufferAttribute(new Float32Array(n), 1); g.setAttribute('position', this.aP); g.setAttribute('teinte', this.aC); g.setAttribute('taille', this.aT);
    // Chaque grain de poussière est une petite boule : éclairée d'un côté par le soleil, dorée à contre-jour, prise dans les phares la nuit
    this.u = { ech: { value: 1 }, amb: { value: new T.Color(1, 1, 1) }, sol: { value: new T.Vector3(0, 1, 0) }, solC: U.solC, phN: U.phN, phP: U.phP, phD: U.phD, phC: U.phC };
    this.m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: `attribute vec4 teinte;attribute float taille;uniform float ech;uniform vec3 sol,amb;varying vec4 c;varying vec3 ph,sv;varying float cj;${FAISCEAU}
      void main(){c=teinte;vec4 q=modelViewMatrix*vec4(position,1.);gl_PointSize=min(taille*ech/max(-q.z,.5),900.);c.a*=smoothstep(1.,9.,-q.z);sv=normalize((viewMatrix*vec4(sol,0.)).xyz);cj=pow(max(dot(normalize(q.xyz),sv),0.),5.);ph=faisceau(q.xyz);
      // Non éclairée, la poussière de nuit reste transparente : elle ne doit pas cacher la route par un voile noir
      c.a*=clamp(.3+1.6*dot(amb,vec3(.33))+1.2*ph.g,0.,1.);gl_Position=projectionMatrix*q;
      // Avancée d'une fraction de sa taille : le sol ne la coupe plus net
      vec4 d=projectionMatrix*vec4(q.xy,min(q.z+min(taille*.4,1.1),-.3),1.);gl_Position.z=d.z/d.w*gl_Position.w;}`,
      fragmentShader: `uniform vec3 amb,solC;varying vec4 c;varying vec3 ph,sv;varying float cj;
      void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;float a=smoothstep(1.,.15,r+.12*sin(p.x*17.+c.a*9.)*sin(p.y*15.));if(a*c.a<.004)discard;vec3 n=vec3(p.x*2.,-p.y*2.,sqrt(max(1.-r*r,0.)));
      gl_FragColor=vec4(c.rgb*(amb+solC*(.34+.42*dot(n,sv)+1.1*cj)+ph*.85),a*c.a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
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
/** Pluie autour de la caméra : chaque goutte est un filet orienté selon sa vitesse apparente, donc couché quand la voiture roule vite. */
export class Pluie {
  constructor(scene, n) {
    const g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(1, 1), B = new Float32Array(n * 3).map(() => Math.random()); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('lieu', new T.InstancedBufferAttribute(B, 3)); this.n = n; this.geo = g; this.d = new T.Vector3(); this.av = null;
    this.u = { dec: { value: new T.Vector3() }, vit: { value: new T.Vector3(0, -1, 0) }, lum: { value: new T.Color() }, force: { value: 0 }, px: { value: 0.001 }, phN: U.phN, phP: U.phP, phD: U.phD, phC: U.phC };
    this.m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: this.u, vertexShader: `attribute vec3 lieu;uniform vec3 dec,vit;uniform float px;varying vec3 l;varying float a;${FAISCEAU}
      void main(){vec3 b=vec3(${BOITE.join('.,')}.),r=(fract(lieu+dec)-.5)*b;vec3 e=vit*.03;float d=length(r),w=max(.0045*min(1.,px*900.),d*px*1.1);vec3 c=normalize(cross(vit,r)+1e-5);r+=e*position.y+c*w*position.x;vec4 q=viewMatrix*vec4(cameraPosition+r,1.);l=faisceau(q.xyz);a=smoothstep(.8,3.,d)*smoothstep(${BOITE[0] / 2}.,${BOITE[0] / 4}.,d);gl_Position=projectionMatrix*q;}`,
      fragmentShader: 'uniform vec3 lum;uniform float force;varying vec3 l;varying float a;void main(){gl_FragColor=vec4(lum+l*.9,a*(.22+.34*force)*clamp(.35+dot(lum+l,vec3(.5)),0.,1.));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.m.frustumCulled = false; scene.add(this.m);
  }
  /** cam : caméra dans le monde affiché ; O : origine de ce monde. */
  maj(dt, cam, O, met, lum) {
    const p = [cam.x + O.x, cam.y + O.y, cam.z + O.z], a = this.av; this.av = p; this.m.visible = met.pluie > 0.05; if (!this.m.visible) return; const v = [met.vent * 5 * Math.cos(met.dir), -9.5, met.vent * 5 * Math.sin(met.dir)];
    if (a && dt > 0) { const c = p.map((x, k) => (x - a[k]) / dt); if (Math.hypot(...c) < 90) this.vc = c; } const V = v.map((x, k) => x - (this.vc?.[k] ?? 0)); this.d.set(...['x', 'y', 'z'].map((k, i) => (((this.d[k] + (V[i] * dt) / BOITE[i]) % 1) + 1) % 1)); this.u.dec.value.copy(this.d); this.u.vit.value.set(...V); this.u.lum.value.copy(lum); this.u.force.value = met.pluie; this.geo.instanceCount = Math.floor(this.n * Math.min(1, 0.15 + met.pluie));
  }
}
