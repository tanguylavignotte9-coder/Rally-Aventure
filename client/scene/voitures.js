// Modèles des voitures, générés par le code. L'avant est vers +x, la droite vers +z.
import * as T from 'three';
import { fusion, M4 } from './monde.js';

// Profils latéraux (x, y) en mètres : caisse puis vitrage. roues : [x arrière, x avant, rayon, demi-voie]
const F = {
  atlas: { caisse: [[-2.05, 0.62], [-2.1, 1.12], [-1.95, 1.3], [0.55, 1.28], [1.75, 1.14], [2.08, 0.95], [2.1, 0.62], [1.7, 0.45], [-1.7, 0.45]], cab: [[-1.75, 1.27], [-1.55, 1.82], [-0.2, 1.88], [0.72, 1.27]], larg: 1.62, cabL: 1.36, roues: [-1.4, 1.4, 0.44, 0.88] },
  harmattan: { caisse: [[-2.35, 0.7], [-2.35, 1.28], [-0.85, 1.3], [0.7, 1.32], [2, 1.24], [2.3, 1.08], [2.32, 0.7], [1.8, 0.48], [-1.9, 0.5]], cab: [[-0.95, 1.29], [-0.8, 1.9], [0.12, 1.93], [0.95, 1.31]], larg: 1.7, cabL: 1.44, roues: [-1.52, 1.5, 0.47, 0.92], benne: true },
  sirocco: { caisse: [[-1.95, 0.75], [-2, 1.25], [-1.5, 1.46], [-0.6, 1.2], [0.9, 1.08], [2.1, 0.76], [2.18, 0.58], [1.5, 0.42], [-1.4, 0.42]], cab: [[-1.05, 1.28], [-0.7, 1.72], [0.1, 1.72], [0.95, 1.06]], larg: 1.36, cabL: 1.22, roues: [-1.45, 1.48, 0.47, 0.92], tubes: true },
  fennec: { caisse: [[-1.45, 0.72], [-1.5, 1.1], [-0.8, 1.12], [0.75, 1], [1.55, 0.86], [1.65, 0.62], [1.2, 0.42], [-1.2, 0.42]], cab: [[-1.1, 1.1], [-0.95, 1.72], [0.15, 1.75], [0.75, 1]], larg: 1.2, cabL: 1.16, roues: [-1.16, 1.18, 0.4, 0.76], tubes: true },
};
const extr = (pts, l, b = 0.07) => { const s = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y))); const g = new T.ExtrudeGeometry(s, { depth: l - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.7, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, -(l - 2 * b) / 2); return g; };
const boite = (x, y, z) => new T.BoxGeometry(x, y, z);
const tube = (a, b, r = 0.035) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(r, r, d.length(), 6); g.applyMatrix4(new T.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()), new T.Vector3(1, 1, 1))); return g; };

const cache = {};
function pieces(type) {
  if (cache[type]) return cache[type]; const f = F[type], [xr, xv, r, vo] = f.roues, l = f.larg, avant = Math.max(...f.caisse.map((p) => p[0])), arr = Math.min(...f.caisse.map((p) => p[0])), noir = '#17191a', pein = [], fixe = [];
  pein.push([extr(f.caisse, l), '#ffffff']); const cab = f.cab.map(([x, y]) => [x, y]); fixe.push([extr(cab, f.cabL, 0.05), '#0d1519']);
  const toit = Math.max(...f.cab.map((p) => p[1])), [, tA, tB] = f.cab; pein.push([boite(tB[0] - tA[0] + 0.12, 0.07, f.cabL + 0.05), '#ffffff', M4((tA[0] + tB[0]) / 2, toit + 0.05, 0)]);
  for (const z of [-1, 1]) { const e = (z * f.cabL) / 2; fixe.push([tube([f.cab[0][0], f.cab[0][1], e], [tA[0], tA[1], e]), noir], [tube([f.cab[3][0], f.cab[3][1], e], [tB[0], tB[1], e]), '#e9e6dd'], [tube([(tA[0] + tB[0]) / 2, toit, e], [(f.cab[0][0] + f.cab[3][0]) / 2 - 0.1, f.cab[0][1], e]), '#e9e6dd']);
    for (const x of [xr, xv]) { const n = 9, a = []; for (let i = 0; i <= n; i++) { const t = Math.PI * (0.06 + (0.88 * i) / n); a.push([x + Math.cos(t) * (r + 0.16), r + 0.02 + Math.sin(t) * (r + 0.17)]); } for (let i = n; i >= 0; i--) { const t = Math.PI * (0.06 + (0.88 * i) / n); a.push([x + Math.cos(t) * (r + 0.09), r + 0.02 + Math.sin(t) * (r + 0.09)]); } const g = extr(a, vo - l / 2 + 0.34, 0.02); g.translate(0, 0, z * (l / 2 + (vo - l / 2 + 0.2) / 2)); pein.push([g, '#ffffff']); fixe.push([boite(0.03, 0.34, 0.3), noir, M4(x - r - 0.13, 0.42, z * vo, 0, 0, -0.15)], [tube([x, r + 0.02, z * (l / 2 - 0.1)], [x + 0.05, 0.75, z * (l / 2 - 0.3)], 0.05), '#d9a326'], [tube([x, r, 0], [x, r, z * (vo - 0.1)], 0.045), '#444']); }
    fixe.push([boite(xv - xr - 1.1, 0.12, 0.1), noir, M4((xr + xv) / 2, 0.5, z * (l / 2 + 0.05))]); }
  fixe.push([boite(0.16, 0.3, l * 0.9), noir, M4(avant + 0.02, 0.62, 0)], [boite(0.7, 0.05, l * 0.72), '#8c9092', M4(avant - 0.22, 0.47, 0, 0, 0, 0.45)], [boite(0.12, 0.2, l * 0.85), noir, M4(arr - 0.02, 0.72, 0)]);
  const roueS = new T.CylinderGeometry(r, r, 0.26, 14); fixe.push([roueS, noir, f.benne ? M4(-1.55, 1.4, 0, 0, 0, 0.1) : f.tubes ? M4(arr + 0.55, 1.42, 0, 0, 0, -0.25) : M4(arr + 0.28, 1.42, 0, 0, 0, 1.2)]);
  if (f.benne) fixe.push([boite(1.3, 0.05, l * 0.86), '#24282a', M4(-1.6, 1.33, 0)]); if (f.tubes) for (const z of [-1, 1]) fixe.push([tube([tA[0], toit, z * 0.5], [arr + 0.1, 1.15, z * 0.42]), '#e9e6dd'], [tube([avant - 0.1, 0.6, z * 0.5], [avant - 0.6, 0.98, z * 0.5]), '#e9e6dd']);
  pein.push([boite(0.34, 0.04, l * 0.95), '#ffffff', M4(tA[0] - 0.12, toit + 0.14, 0, 0, 0, 0.12)]); fixe.push([tube([tB[0] - 0.05, toit + 0.13, -0.48], [tB[0] - 0.05, toit + 0.13, 0.48], 0.03), noir], [tube([-0.7, toit, 0.35], [-0.95, toit + 0.85, 0.35], 0.012), noir]);
  const phares = []; for (const z of [-0.4, -0.13, 0.13, 0.4]) phares.push([new T.SphereGeometry(0.085, 8, 6), '#fff', M4(tB[0] + 0.02, toit + 0.15, z, 0, 0, 0, 0.7, 1, 1)]); for (const z of [-1, 1]) phares.push([boite(0.07, 0.12, 0.3), '#fff', M4(avant + 0.03, type === 'harmattan' ? 1 : 0.8, z * l * 0.36)]);
  const feux = [-1, 1].map((z) => [boite(0.06, 0.13, 0.24), '#fff', M4(arr - 0.05, 1.02, z * l * 0.38)]);
  const roue = [[new T.CylinderGeometry(r, r, 0.3, 20), noir, M4(0, 0, 0, Math.PI / 2)], [new T.CylinderGeometry(r * 0.58, r * 0.58, 0.32, 14), '#b9bcbd', M4(0, 0, 0, Math.PI / 2)], [new T.CylinderGeometry(r * 0.2, r * 0.2, 0.34, 8), '#33383a', M4(0, 0, 0, Math.PI / 2)]]; for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; roue.push([boite(r * 0.34, r * 0.13, 0.335), '#3a3f41', M4(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38, 0, 0, 0, a)]); } for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.283; roue.push([boite(0.05, 0.07, 0.31), '#0e0f10', M4(Math.cos(a) * r, Math.sin(a) * r, 0, 0, 0, a)]); }
  return (cache[type] = { pein: fusion(pein), fixe: fusion(fixe), phares: fusion(phares), feux: fusion(feux), roue: fusion(roue), f, avant, arr, toit });
}

const plaque = (c, contraste) => { const k = document.createElement('canvas'); k.width = 256; k.height = 128; const x = k.getContext('2d'); x.fillStyle = '#f7f4ea'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#ff5a1f'; x.fillRect(0, 0, 256, 20); x.fillStyle = '#111'; x.font = 'italic 800 92px "Arial Narrow",Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(c.numero, 128, 78); const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; return t; };

export class Voiture3D {
  constructor(c, qualite) {
    this.c = c; const P = pieces(c.type), g = (this.g = new T.Group()); this.P = P; this.corps = new T.Group(); g.add(this.corps); this.roues = [];
    const peinture = new T.MeshStandardMaterial({ color: c.couleur, vertexColors: true, roughness: 0.38, metalness: 0.12 }), mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
    this.mPhare = new T.MeshBasicMaterial({ color: '#cfd6d8' }); this.mFeu = new T.MeshBasicMaterial({ color: '#5a0d08' });
    for (const [geo, m] of [[P.pein, peinture], [P.fixe, mat], [P.phares, this.mPhare], [P.feux, this.mFeu]]) { const o = new T.Mesh(geo, m); o.castShadow = m === peinture || m === mat; o.receiveShadow = true; this.corps.add(o); }
    const tx = new T.MeshStandardMaterial({ map: plaque(c), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 }), l = P.f.larg / 2 + 0.012;
    for (const z of [-1, 1]) { const p = new T.Mesh(new T.PlaneGeometry(0.78, 0.39), tx); p.position.set(-0.15, 0.93, z * l); if (z < 0) p.rotation.y = Math.PI; this.corps.add(p); }
    const pt = new T.Mesh(new T.PlaneGeometry(0.7, 0.35), tx); pt.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); pt.position.set((P.f.cab[1][0] + P.f.cab[2][0]) / 2, P.toit + 0.095, 0); this.corps.add(pt);
    const [xr, xv, r, vo] = P.f.roues; for (const x of [xv, xr]) for (const z of [-1, 1]) { const pv = new T.Group(), m = new T.Mesh(P.roue, mat); m.castShadow = true; pv.position.set(x, r, z * vo); pv.add(m); g.add(pv); this.roues.push({ pv, m, av: x > 0, r }); }
    // Halo de phares visible de loin
    const hc = document.createElement('canvas'); hc.width = hc.height = 64; const x = hc.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.2, 'rgba(255,244,214,.5)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    this.halo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(hc), blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.halo.position.set(P.avant + 0.3, 1, 0); this.corps.add(this.halo);
    this.rot = 0;
  }
  maj(p, dt, nuit, cam) {
    const pas = Math.min(dt, 0.1); this.rot -= (p.v * pas * (p.accel || 1)) / this.roues[0].r;
    this.corps.rotation.set(-p.roulis, 0, p.tangage); this.corps.position.y = p.assiette;
    this.roues.forEach((w, i) => { w.m.rotation.z = this.rot; w.pv.rotation.y = w.av ? -p.volant : 0; w.pv.position.y = w.r + p.debat[i]; });
    this.mFeu.color.set(p.frein > 0.08 ? '#ff2a14' : nuit > 0.3 ? '#a01208' : '#5a0d08'); this.mPhare.color.set(nuit > 0.25 ? '#fffbe8' : '#cfd6d8');
    const a = Math.cos(p.psi) * (cam.x - this.g.position.x) + Math.sin(p.psi) * (cam.z - this.g.position.z), d = Math.hypot(cam.x - this.g.position.x, cam.z - this.g.position.z) || 1; const f = Math.max(0, a / d) ** 3 * (0.12 + 0.88 * nuit); this.halo.material.opacity = f; this.halo.visible = f > 0.02; this.halo.scale.setScalar(1.5 + d * 0.016);
  }
}
