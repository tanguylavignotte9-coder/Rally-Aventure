// Monde 3D : relief par tuiles, ruban de route, décor, ciel. L'origine flotte avec la caméra
// (le parcours fait plus de 1000 km, bien trop pour la précision des cartes graphiques).
import * as T from 'three';
import { STEP, BIOMES, baseHeight, melange, LIGNE_DEPART, reliefDanger, dangerEn, creux } from '/shared/route.js';
import { C, nature, DECOR } from './formes.js';
import { Matieres, dose, GRAVIER } from './matieres.js';
import { Horizon, OmbresLointaines } from './horizon.js';
import { eclairer, ombrer, U } from './eclairage.js';
import { modeles, LIEUX, PEUPLEMENT } from './ouvrages.js';
import { hash2, noise1, noise2, smooth, clamp, lerp } from '/shared/rng.js';
import { meteo } from '/shared/weather.js';

// sol bas, sol haut, pente
const SOLS = { dunes: ['#dca765', '#edc58a', '#c98d4e'], piste: ['#b8976a', '#c7a97c', '#8d6e50'], rocaille: ['#8f6a55', '#a88067', '#6d4b3e'], montagne: ['#7d8058', '#a39a83', '#77695b'], oued: ['#a06b4a', '#bd8559', '#87492f'], chott: ['#e3dccb', '#eee9dc', '#c9bfa8'], savane: ['#a8924d', '#bda75c', '#8d5b38'], foret: ['#56693a', '#6e7a46', '#66543c'], plaine: ['#8c9a4c', '#b3a859', '#7d6a45'] };
const SOL = BIOMES.map((b) => SOLS[b.id].map(C));
const COUL_ROUTE = ['#dcae6c', '#b9a585', '#a08672', '#b26f49', '#ddd2ba', '#626163'].map(C);
/** Profil de l'accotement : hauteur par rapport à la route, à e mètres du bord. */
const talus = (e) => (e < 0.9 ? 0.133 * e : e < 2.1 ? 0.12 + (e - 0.9) * 0.067 : 0.2 - (e - 2.1) * 0.306);
const BATI = new Set(['maison', 'kasbah', 'chalet', 'grange', 'silo', 'cabane', 'case', 'camion', 'tenteNomade', 'ruine', 'eolienne', 'tasBois', 'epave']);
/** Posés à plat sur la pente, et non dressés. */
const COUCHES = new Set(['souche', 'dalles', 'rocher', 'os', 'cailloux', 'pierre']), HAUT = new T.Vector3(0, 1, 0), vN = new T.Vector3(), qN = new T.Quaternion(), aN = new T.Color();
const TUILE = 320, RAYON = 1500, LOIN = 2560, RLOIN = 15000;

function toile(w, hh, f) { const c = document.createElement('canvas'); c.width = w; c.height = hh; f(c.getContext('2d'), w, hh); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }

const aM = {};
/** Distances le long de la route (km) où l'on guette une averse à l'horizon. */
const LOINTAINS = [7, 16, -7, 28];
export class Monde {
  constructor(route, scene, qualite) {
    this.route = route; this.scene = scene; this.q = qualite; this.g = new T.Group(); scene.add(this.g);
    this.ox = 0; this.oz = 0; this.tuiles = new Map(); this.loin = new Map(); this.rubans = new Map(); this.lieux = []; this.attente = [];
    this.mat = new Matieres(qualite.mobile); this.mSol = this.mat.sol; this.mRoute = this.mat.route; this.mObst = this.mat.obstacle;
    this.mLoin = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.mLoin.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMonde=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMonde;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(length(vMonde.xz)<1180.) discard;'); }; eclairer(this.mLoin);
    this.mPierre = eclairer(new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    this.uV = { temps: { value: 0 }, vent: { value: 0.4 }, phase: { value: 0 } };
    this.planter();
    this.ciel(); this.objets(); this.horizon = new Horizon(route, this.g, qualite.mobile); this.ombres = new OmbresLointaines(this.g, qualite.mobile ? 500 : 2200, qualite.mobile ? 38 : qualite.beau ? 95 : 60);
  }
  detruire() { this.scene.remove(this.g); this.scene.remove(this.dome); this.mat.liberer(); this.g.traverse((o) => { o.geometry?.dispose(); }); }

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
    const n = loin ? 20 : route ? (this.q.mobile ? 56 : 80) : 24, pas = taille / n, w = n + 1, P = new Float32Array((w * w + 4 * w) * 3), NN = new Float32Array(P.length), UV = new Float32Array((P.length / 3) * 2), K = new Float32Array(P.length), H = new Float32Array(w * w), DO = new Float32Array((P.length / 3) * 4), y0 = R.Y[Math.min(a, R.N - 1)];
    for (let j = 0, k = 0; j < w; j++) for (let i = 0; i < w; i++, k++) { const x = x0 + i * pas, z = z0 + j * pas; H[k] = (route ? this.hauteur(x, z, a, b) : baseHeight(R, x, z)) - y0 - (loin ? 14 : 0); }
    const m = {}; for (let j = 0, k = 0; j < w; j++) for (let i = 0; i < w; i++, k++) {
      const x = x0 + i * pas, z = z0 + j * pas; P[k * 3] = i * pas; P[k * 3 + 1] = H[k]; P[k * 3 + 2] = j * pas; UV[k * 2] = (i * pas) / 8; UV[k * 2 + 1] = (j * pas) / 8; melange(R, x, m);
      const gx = (H[j * w + Math.min(n, i + 1)] - H[j * w + Math.max(0, i - 1)]) / (2 * pas), gz = (H[Math.min(n, j + 1) * w + i] - H[Math.max(0, j - 1) * w + i]) / (2 * pas), pente = smooth(0.32, 0.75, Math.hypot(gx, gz)), nl = 1 / Math.hypot(gx, 1, gz), va = clamp(0.5 + 0.55 * noise2(x / 70, z / 70, 91) + 0.25 * noise2(x / 13, z / 13, 92), 0, 1), A = SOL[m.b], B = SOL[m.b2];
      const alt = H[k] + y0, roche = m.b === 4 || m.b === 2 ? 1 - m.t : m.b2 === 4 || m.b2 === 2 ? m.t : 0, strate = loin ? 1 : 1 + 0.17 * roche * pente * Math.sin(alt * 1.15 + 2 * noise2(x / 60, z / 60, 93)), neige = smooth(95, 150, H[k] + 35 * noise2(x / 160, z / 160, 94)) * smooth(110, 190, m.mont) * (1 - 0.75 * pente);
      NN[k * 3] = -gx * nl; NN[k * 3 + 1] = nl; NN[k * 3 + 2] = -gz * nl;
      if (!loin) DO.set(dose(BIOMES[m.b].id, BIOMES[m.b2].id, m.t, pente, neige), k * 4);
      for (let c = 0; c < 3; c++) { const u = lerp(lerp(A[0][c], A[1][c], va), A[2][c], pente), v = lerp(lerp(B[0][c], B[1][c], va), B[2][c], pente); K[k * 3 + c] = lerp(lerp(u, v, m.t) * (0.93 + 0.14 * hash2(i, j, cx * 7 + cz)) * strate, [0.86, 0.89, 0.93][c] * 0.92, neige); }
    }
    // Jupes : cachent les fentes entre tuiles de résolutions différentes
    const I = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * w + i; I.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
    let q = w * w; for (const [f, inv] of [[(i) => i, 0], [(i) => n * w + i, 1], [(i) => i * w, 1], [(i) => i * w + n, 0]]) { for (let i = 0; i < w; i++) { const s = f(i); for (let c = 0; c < 3; c++) { P[(q + i) * 3 + c] = P[s * 3 + c]; K[(q + i) * 3 + c] = K[s * 3 + c]; NN[(q + i) * 3 + c] = NN[s * 3 + c]; } for (let c = 0; c < 4; c++) DO[(q + i) * 4 + c] = DO[s * 4 + c]; for (let c = 0; c < 2; c++) UV[(q + i) * 2 + c] = UV[s * 2 + c]; P[(q + i) * 3 + 1] -= loin ? 60 : 6; if (i < n) { const u = f(i), v = f(i + 1); inv ? I.push(u, q + i, v, v, q + i, q + i + 1) : I.push(u, v, q + i, v, q + i + 1, q + i); } } q += w; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('color', new T.BufferAttribute(K, 3)); g.setAttribute('normal', new T.BufferAttribute(NN, 3)); if (!loin) { g.setAttribute('uvSol', new T.BufferAttribute(UV, 2)); g.setAttribute('doses', new T.BufferAttribute(DO, 4)); } g.setIndex(I);
    const mesh = new T.Mesh(g, loin ? this.mLoin : this.mSol); mesh.receiveShadow = !loin; mesh.userData = { x: x0, z: z0, y: y0 }; this.g.add(mesh);
    if (!loin) mesh.userData.decor = this.semer(cx, cz, x0, z0, H, w, pas, y0, route ? a : 1, route ? b : 0);
    return mesh;
  }

  // ---- Végétation : version détaillée près de la caméra, simplifiée au loin, petits détails au bord de la route ----
  planter() {
    const m = this.q.mobile, F = nature(); this.decor = {}; this.portee = m ? { pres: 60, petit: 60, loin: 620 } : this.q.beau ? { pres: 190, petit: 175, loin: 1300 } : { pres: 135, petit: 125, loin: 1050 };
    const mat = (vent, plat, brin) => { const x = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: plat ? T.DoubleSide : T.FrontSide }); if (vent) { x.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.uV); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float temps,vent,phase;').replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat ph=phase+instanceMatrix[3].x*.21+instanceMatrix[3].z*.17;float ba=(sin(temps*1.6+ph)+.45*sin(temps*3.9+ph*2.3)+.6)*vent*${vent.toFixed(3)}*max(transformed.y,0.);transformed.x+=ba;transformed.z+=ba*.4;`); }; x.customProgramCacheKey = () => 'vent' + vent; } return eclairer(x, { feuille: vent ? 0.16 : 0, herbe: brin }); };
    const faire = (g, x, cap, ombre) => { const o = new T.InstancedMesh(g, x, cap); o.count = 0; o.frustumCulled = false; o.castShadow = ombre; o.receiveShadow = true; o.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3); this.g.add(o); return o; };
    for (const [t, f] of Object.entries(F)) { const x = mat(f.vent, f.petit || t === 'palmier' || t === 'roseaux', (f.petit && f.vent) || t === 'roseaux'); this.decor[t] = { petit: f.petit, pres: faire(f.pres, x, f.petit ? (m ? 900 : this.q.beau ? 7500 : 4500) : m ? 160 : this.q.beau ? 900 : 520, !f.petit), loin: f.loin ? faire(f.loin, x, m ? 1100 : 3200, false) : null }; }
  }
  semer(cx, cz, x0, z0, H, w, pas, y0, a, b) {
    const R = this.route, out = {}, m = melange(R, x0 + TUILE / 2, {}), bio = BIOMES[m.t > 0.3 && hash2(cx, cz, 3) < m.t ? m.b2 : m.b], D = DECOR[bio.id], proche = a <= b, o = new T.Object3D();
    const lieux = this.sites.filter((l) => l.x > x0 - 40 && l.x < x0 + TUILE + 40 && l.z > z0 - 40 && l.z < z0 + TUILE + 40), veg = Math.max(m.veg, 0.28);
    const nb = Math.round(veg * (this.q.mobile ? 48 : 125) * (proche ? 1.7 : 0.8)), np = proche ? Math.round(D.dens * (this.q.mobile ? 420 : this.q.beau ? 3400 : 2400)) : 0;
    for (let i = 0; i < nb + np; i++) {
      const petit = i >= nb, r = (k) => hash2(cx * 131 + i, cz * 57 + k, 77), bord = proche && (petit || i % 5 < 3); let x, z;
      if (bord) { const k = Math.min(b, a + Math.floor(r(1) * (b - a + 1))), av = (r(4) - 0.5) * STEP, d = (R.HW[k] + (petit ? 0.45 + r(2) ** 2.4 * 32 : 4 + r(2) ** 1.7 * 42)) * (r(3) < 0.5 ? -1 : 1), co = Math.cos(R.TH[k]), si = Math.sin(R.TH[k]); x = R.X[k] - si * d + co * av; z = R.Z[k] + co * d + si * av; if (x < x0 || z < z0 || x >= x0 + TUILE || z >= z0 + TUILE) continue; } else { x = x0 + r(1) * TUILE; z = z0 + r(2) * TUILE; }
      // Bosquets et clairières : les éléments se regroupent au lieu de se répartir au hasard
      if (petit ? 0.75 * noise2(x / 11, z / 11, 14) + 0.55 * noise2(x / 38, z / 38, 15) < (r(13) - 0.42) * 1.1 : 0.8 * noise2(x / 62, z / 62, 12) + 0.35 * noise2(x / 21, z / 21, 13) < (r(13) - 0.36) * 0.95) continue;
      let u = r(5); const L = petit ? D.petit : D.grand; let t = L[0][0]; for (const [n, p] of L) { t = n; if ((u -= p) < 0) break; }
      let dr = 1e9, kr = 0;
      if (proche) { let ok = true; const marge = petit ? 0.35 : t === 'buisson' || t === 'epineux' ? 3 : 4.8; for (let k = a; k <= b; k++) { const dx = x - R.X[k], dz = z - R.Z[k], d2 = dx * dx + dz * dz; if (d2 > 2500) continue; const l = R.HW[k] + marge + this.aire(k), e = Math.sqrt(d2) - R.HW[k]; if (d2 < l * l) { ok = false; break; } if (e < dr) { dr = e; kr = k; } } if (!ok) continue; }
      if (!petit && lieux.some((l) => (x - l.x) ** 2 + (z - l.z) ** 2 < l.r * l.r)) continue;
      const fx = (x - x0) / pas, fz = (z - z0) / pas, i0 = Math.min(w - 2, Math.floor(fx)), j0 = Math.min(w - 2, Math.floor(fz)), tx = fx - i0, tz = fz - j0, k = j0 * w + i0; let y = lerp(lerp(H[k], H[k + 1], tx), lerp(H[k + w], H[k + w + 1], tx), tz);
      if (Math.abs(H[k + 1] - H[k]) / pas > 0.7) continue; if (dr < 4.2) y = Math.max(y, R.Y[kr] - y0 + talus(dr));
      const gros = (t === 'rocher' || t === 'dalles' || t === 'piton') && r(8) > 0.86 ? 1.8 : 0, e = 0.65 + r(6) * 0.8 + gros;
      o.position.set(x - x0, y - (petit ? 0.03 : 0.12), z - z0); o.rotation.set(0, r(7) * 6.28, petit ? 0 : (r(10) - 0.5) * 0.08); if (COUCHES.has(t)) { const gx = (H[k + 1] - H[k]) / pas, gz = (H[k + w] - H[k]) / pas; if (t === 'souche' && Math.hypot(gx, gz) > 0.45) continue; o.quaternion.setFromUnitVectors(HAUT, vN.set(-gx, 1, -gz).normalize()).multiply(qN.setFromAxisAngle(HAUT, r(7) * 6.28)); } o.scale.set(e, e * (0.88 + r(11) * 0.28), e); o.updateMatrix();
      const c = 0.82 + r(9) * 0.34, te = (r(12) - 0.5) * 0.14, S = (out[t] ??= { m: [], c: [], p: [] }); if (!petit) S.p.push((H[k + 1] - H[k]) / pas, (H[k + w] - H[k]) / pas, e); S.m.push(...o.matrix.elements); S.c.push(c * (1 + te), c, c * (0.95 - te));
    }
    for (const t in out) { out[t].m = new Float32Array(out[t].m); out[t].c = new Float32Array(out[t].c); }
    return out;
  }
  replanter() {
    this.px = this.ox; this.pz = this.oz; this.py = this.oy; this.uV.phase.value = (this.px * 0.21 + this.pz * 0.17) % 6.28318530718; const P = this.portee, liste = [];
    for (const d of Object.values(this.decor)) { d.pres.count = 0; if (d.loin) d.loin.count = 0; } const OL = this.ombres; OL?.vider();
    const l = [...this.tuiles.values()].filter((m) => m.userData.decor).map((m) => [this.dist(m), m]).sort((a, b) => a[0] - b[0]);
    for (const [dt, m] of l) {
      if (dt > P.loin) break; const X = m.userData.x - this.px, Y = m.userData.y - this.py, Z = m.userData.z - this.pz;
      for (const t in m.userData.decor) {
        const D = this.decor[t], S = m.userData.decor[t]; if (D.petit && dt > P.petit + 230) continue;
        for (let i = 0, n = S.c.length / 3; i < n; i++) {
          const q = i * 16, x = S.m[q + 12] + X, z = S.m[q + 14] + Z, d = Math.sqrt(x * x + z * z); let o, f = 1;
          if (D.petit) { if (d > P.petit) continue; o = D.pres; f = smooth(P.petit, P.petit * 0.7, d); } else { o = d < P.pres ? D.pres : D.loin; if (o === D.pres && o.count >= o.instanceMatrix.count) o = D.loin; if (OL && d > 25 && d < 640) OL.poser(t, x, S.m[q + 13] + Y, z, S.p[i * 3 + 2], S.p[i * 3], S.p[i * 3 + 1]); }
          if (o.count >= o.instanceMatrix.count) continue; const A = o.instanceMatrix.array, k = o.count * 16; for (let c = 0; c < 11; c++) A[k + c] = S.m[q + c] * f; A[k + 11] = 0; A[k + 12] = x; A[k + 13] = S.m[q + 13] + Y; A[k + 14] = z; A[k + 15] = 1; const C_ = o.instanceColor.array; for (let c = 0; c < 3; c++) C_[o.count * 3 + c] = S.c[i * 3 + c]; o.count++;
        }
      }
    }
    OL?.fini();
    for (const d of Object.values(this.decor)) for (const o of [d.pres, d.loin]) if (o) { o.visible = o.count > 0; for (const [a, n] of [[o.instanceMatrix, 16], [o.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, o.count) * n); a.needsUpdate = true; } }
  }
  dist(m) { return Math.hypot(m.userData.x + TUILE / 2 - this.ox, m.userData.z + TUILE / 2 - this.oz); }

  // ---- Route ----
  ruban(n) {
    const R = this.route, NB = 50, a = n * NB, b = Math.min(R.N - 1, a + NB); if (a >= R.N - 1 || a < 0) return null;
    // Chaussée (7 colonnes), puis accotements gauche et droit, plaqués avec la texture du terrain
    const prof = [[-1, 0.9], [-1, 0], [-0.5, 0], [0, 0], [0.5, 0], [1, 0], [1, 0.9], [-1, 5.2], [-1, 2.1], [-1, 0.9], [1, 0.9], [1, 2.1], [1, 5.2]], w = prof.length, bombe = [0, 0, -0.01, 0.03, -0.01], P = [], K = [], U = [], KS = [], DO = [], PI = [], US = [], I = [[], []], x0 = R.X[a], z0 = R.Z[a], y0 = R.Y[a], m = {}, tx = Math.floor(x0 / 320) * 320, tz = Math.floor(z0 / 320) * 320;
    for (let i = a; i <= b; i++) {
      const c = [0, 0, 0]; let np = 0; for (let k = Math.max(0, i - 3); k <= Math.min(R.N - 1, i + 3); k++) if ((R.SF[k] === 5) === (R.SF[i] === 5)) { np++; for (let e = 0; e < 3; e++) c[e] += COUL_ROUTE[R.SF[k]][e]; }
      const sx = -Math.sin(R.TH[i]), sz = Math.cos(R.TH[i]); melange(R, R.X[i], m); const S = SOL[m.b], S2 = SOL[m.b2], do_ = dose(BIOMES[m.b].id, BIOMES[m.b2].id, m.t, 0, 0), ai = this.aire(i) > 5;
      prof.forEach(([u, e], j) => {
        const bas = j > 6, el = e > 0 && e < 5 ? e + 0.38 * noise1(i * 0.71 + u * 50, 15 + (e > 1)) : e, d = u * R.HW[i] + Math.sign(u) * el, bord = clamp(el / 2.1, 0, 1), f = (i % 2 ? 1 : 0.985) * (1 - 0.5 * smooth(0.36, 0.7, R.RB[i]) * hash2(i, j, 83)), X = R.X[i] + sx * d, Z = R.Z[i] + sz * d, va = clamp(0.5 + 0.55 * noise2(X / 70, Z / 70, 91) + 0.25 * noise2(X / 13, Z / 13, 92), 0, 1);
        P.push(X - x0, R.Y[i] - y0 + (ai ? -0.03 * e : e ? talus(e) : bombe[j] ?? 0), Z - z0);
        for (let q = 0; q < 3; q++) { K.push((c[q] / np) * f); KS.push(lerp(lerp(S[0][q], S[1][q], va), lerp(S2[0][q], S2[1][q], va), m.t)); }
        US.push((X - tx) / 8, (Z - tz) / 8); U.push(d / 10, ((i - a) * STEP) / 10); DO.push(...do_); PI.push(d - R.LINE[i], d / R.HW[i], GRAVIER[R.SF[i]], j > 6 ? Math.max(0.01, bord) : e ? bord : 0);
      });
      if (i < b) { const g = R.SF[i] === 5 ? 1 : 0; for (let j = 0; j < w - 1; j++) { if (j === 6 || j === 9) continue; const q = (i - a) * w + j; I[g].push(q, q + 1, q + w, q + 1, q + w + 1, q + w); } }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); for (const [n_, l, t] of [['uvSol', US, 2], ['terrain', KS, 3], ['doses', DO, 4], ['piste', PI, 4]]) g.setAttribute(n_, new T.Float32BufferAttribute(l, t)); g.setIndex(I.flat()); let o = 0; I.forEach((l, k) => { g.addGroup(o, l.length, k); o += l.length; }); g.computeVertexNormals();
    const N = g.attributes.normal, v = new T.Vector3(), v2 = new T.Vector3(); for (let i = 0; i <= b - a; i++) for (const [p, q] of [[0, 9], [6, 10]]) { v.fromBufferAttribute(N, i * w + p).add(v2.fromBufferAttribute(N, i * w + q)).normalize(); N.setXYZ(i * w + p, v.x, v.y, v.z); N.setXYZ(i * w + q, v.x, v.y, v.z); }
    const mesh = new T.Mesh(g, this.mRoute); mesh.receiveShadow = true; mesh.userData = { x: x0, y: y0, z: z0 }; this.g.add(mesh); return mesh;
  }

  // ---- Ouvrages : arches, bivouacs, balises, public ----
  objets() {
    this.modeles = modeles(); this.garde = new Set(Object.values(this.modeles)); const R = this.route;
    // Blanc pur = partie teintée par l'exemplaire ; le reste garde sa couleur (peau, bois, métal)
    const mat = (cle, bouge = '', o = {}) => { const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, ...o }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.uV); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float temps,vent;').replace('#include <color_vertex>', '#include <color_vertex>\n#if defined(USE_INSTANCING_COLOR)\nvColor.rgb=min(color.r,min(color.g,color.b))>.985?instanceColor.rgb:color.rgb;\n#endif').replace('#include <begin_vertex>', `#include <begin_vertex>\nfloat ph=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3;${bouge}`); }; m.customProgramCacheKey = () => cle; return eclairer(m); };
    this.mats = { objet: mat('objet'), foule: mat('foule', 'transformed.y+=.13*pow(abs(sin(temps*(2.6+fract(ph))+ph)),2.);transformed.x+=.05*sin(temps*2.1+ph)*transformed.y;'), tissu: mat('tissu', 'float dr=max(position.x-.05,0.);transformed.z+=dr*(.12+.25*vent)*sin(temps*6.-position.x*3.6+ph);', { side: T.DoubleSide }) };
    this.mLum = new T.MeshBasicMaterial({ color: '#26343a' }); this.mFeu = new T.MeshBasicMaterial({ vertexColors: true });
    const degr = (f) => toile(64, 64, (x) => { const im = x.createImageData(64, 64); for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const k = (j * 64 + i) * 4; im.data.set([255, 255, 255, 255 * clamp(f((i - 31.5) / 32, (j - 31.5) / 32), 0, 1)], k); } x.putImageData(im, 0, 0); });
    this.mPool = new T.MeshBasicMaterial({ map: degr((x, y) => (1 - Math.hypot(x, y)) ** 1.6), color: '#ffd9a0', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }); this.modeles.pool = new T.PlaneGeometry(17, 17).rotateX(-Math.PI / 2); this.garde.add(this.modeles.pool);
    this.mEau = new T.MeshStandardMaterial({ map: degr((x, y) => 3 * (1 - Math.max(Math.abs(x), Math.abs(y))) + 0.4 * noise2(x * 6, y * 6, 3)), color: '#38433a', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.8, depthWrite: false, envMap: this.q.env ?? null, polygonOffset: true, polygonOffsetFactor: -4 }); this.mCrue = this.mEau.clone(); this.mCrue.color.set('#6b5236'); this.mCrue.opacity = 0.96; this.mCrue.roughness = 0.55; this.mCrue.envMapIntensity = 0.12; eclairer(this.mEau); eclairer(this.mCrue); this.mFil = new T.LineBasicMaterial({ color: '#2a2c2d', transparent: true, opacity: 0.7 });
    this.partages = new Set([...this.mat.liste, this.mLoin, ...Object.values(this.mats), this.mLum, this.mFeu, this.mPool, this.mEau, this.mCrue, this.mFil, this.mPierre]);
    this.tournants = new Set();
    this.lieux = [{ s: LIGNE_DEPART, k: 'arche', t: 'DÉPART' }, { s: R.total - 12, k: 'arche', t: 'ARRIVÉE' }, ...R.secteurs.slice(1).map((q) => ({ s: q.s0, k: R.bivouacs.some((b) => b.secteur === q.i) ? 'bivouac' : 'arche', t: R.bivouacs.some((b) => b.secteur === q.i) ? q.nom.toUpperCase() : `PASSAGE ${q.i}` }))];
    this.lieux.forEach((l) => (l.i = clamp(Math.round(l.s / STEP), 0, R.N - 1)));
    this.poses = new Map(); this.sites = this.peupler(); this.lieux.push(...this.sites);
    // Vie dans le ciel : oiseaux et hélicoptère de la télévision
    this.oiseaux = new T.InstancedMesh(this.modeles.oiseau, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), 16); this.oiseaux.frustumCulled = false; this.g.add(this.oiseaux);
    this.helico = new T.Group(); const h = new T.Mesh(this.modeles.helico, eclairer(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))); h.castShadow = true; this.rotor = new T.Mesh(this.modeles.rotor, h.material); this.rotor.position.set(0.3, 1.5, 0); this.helico.add(h, this.rotor); this.helico.visible = false; this.g.add(this.helico);
  }
  /** Choisit les lieux de vie le long du parcours, toujours à l'écart de la chaussée et sur terrain praticable. */
  peupler() {
    const R = this.route, out = [], fixes = this.lieux.map((l) => l.s);
    for (let s = 260, n = 0; s < R.total - 500; n++) {
      const i = Math.round(s / STEP), r = (k) => hash2(n, k, R.seed + 61), P = PEUPLEMENT[BIOMES[R.BI[i]].id]; s += P.pas * (0.45 + 1.1 * r(1)); if (fixes.some((f) => Math.abs(f - i * STEP) < 420)) continue;
      let u = r(2) * Object.values(P.l).reduce((a, b) => a + b, 0), type; for (type in P.l) if ((u -= P.l[type]) < 0) break;
      for (const essai of [0, 1, 2, 3]) { const L = LIEUX[essai > 1 ? 'commissaires' : type], c = (r(3) < 0.5) === (essai % 2 === 0) ? 1 : -1, d = c * (R.HW[i] + L.d), x = R.X[i] - Math.sin(R.TH[i]) * d, z = R.Z[i] + Math.cos(R.TH[i]) * d; if (!this.libre(x, z, L.r * 0.75, i) || !this.plat(x, z, L.r, R.Y[i])) continue; out.push({ s: i * STEP, i, k: 'site', type: essai > 1 ? 'commissaires' : type, c, x, z, r: L.r, d: L.d, n }); break; }
    }
    return out;
  }
  libre(x, z, r, i) { const R = this.route; for (let k = Math.max(0, i - 90); k <= Math.min(R.N - 1, i + 90); k++) { const l = r + R.HW[k] + 2.2; if ((x - R.X[k]) ** 2 + (z - R.Z[k]) ** 2 < l * l) return false; } return true; }
  plat(x, z, r, y) { const R = this.route, h = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => baseHeight(R, x + a, z + b)); return Math.max(...h) - Math.min(...h) < 1.5 + r * 0.42 && Math.abs(h[0] - y) < 9 + r * 0.5; }
  occupe(x, z) { for (const l of this.sites) if (Math.abs(l.x - x) < l.r && Math.abs(l.z - z) < l.r) return true; return false; }
  /** Pose des exemplaires d'un modèle. Élément : [x, y, z, rotation, échelle ou [x,y,z], couleur, inclinaison]. */
  instances(cle, liste, coul, base) {
    const mat = /^lum/.test(cle) ? this.mLum : cle === 'feu' ? this.mFeu : cle === 'pool' ? this.mPool : cle === 'persoBras' ? this.mats.foule : cle === 'drapeau' || cle === 'fanion' ? this.mats.tissu : this.mats.objet;
    const m = new T.InstancedMesh(this.modeles[cle], mat, liste.length), o = new T.Object3D(), c = new T.Color(); o.rotation.order = 'YZX';
    liste.forEach(([x, y, z, r, e = 1, k, inc = 0], i) => { o.position.set(x - base.x, y - base.y, z - base.z); o.rotation.set(0, r, inc); Array.isArray(e) ? o.scale.set(...e) : o.scale.setScalar(e); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.set(k ?? coul ?? '#f4f1ea')); });
    m.castShadow = mat !== this.mLum && mat !== this.mPool && mat !== this.mFeu; m.receiveShadow = m.castShadow; return m;
  }
  /** Regroupe les objets par modèle, avec leurs compléments (fenêtres éclairées, pales, halos). */
  assembler(g, objets, base) {
    const L = {}; const plus = { maison: 'lumMaison', kasbah: 'lumMaison', chalet: 'lumChalet', lampadaire: 'lumLampe' };
    for (const [cle, ...v] of objets) { (L[cle] ??= []).push(v); if (plus[cle]) (L[plus[cle]] ??= []).push(v); if (cle === 'lampadaire' || cle === 'feu') (L.pool ??= []).push([v[0], v[1] + 0.12, v[2], 0, cle === 'feu' ? 0.5 : 1]);
      const t = cle === 'eolienne' ? ['pales', 1.3, 34.3, 0.55] : cle === 'pompeVent' ? ['ailettes', 0.38, 7.1, 2.2] : null; if (t) { const m = new T.Mesh(this.modeles[t[0]], this.mSimple ??= this.partager(eclairer(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })))), p = new T.Group(); p.position.set(v[0] - base.x, v[1] - base.y, v[2] - base.z); p.rotation.y = v[3]; m.position.set(t[1], t[2], 0); m.rotation.x = v[0]; m.userData.vit = t[3]; p.add(m); g.add(p); this.tournants.add(m); } }
    for (const k in L) g.add(this.instances(k, L[k], null, base));
  }
  partager(m) { this.partages.add(m); return m; }
  sol(x, z, large) { if (!large) return this.hauteur(x, z); return Math.min(...[[0, 0], [large, large], [-large, large], [large, -large], [-large, -large]].map(([a, b]) => this.hauteur(x + a, z + b))); }
  site(l) {
    const R = this.route, i = l.i, base = { x: R.X[i], y: R.Y[i], z: R.Z[i] }, g = new T.Group(), out = [], th = R.TH[i], nx = -Math.sin(th) * l.c, nz = Math.cos(th) * l.c, phi = Math.atan2(-nx, -nz), ax = Math.cos(phi), az = -Math.sin(phi); g.userData = base;
    LIEUX[l.type].f((cle, a, b, rot = 0, e = 1, coul) => { const x = l.x + ax * a + nx * b, z = l.z + az * a + nz * b, gros = BATI.has(cle); if (!this.libre(x, z, gros ? 3.5 : 0.6, i)) return; out.push([cle, x, this.sol(x, z, gros ? 2.4 : 0) - 0.05, z, phi + rot, e, coul]); }, (k) => hash2(l.n * 7 + 1, k, R.seed + 62));
    this.assembler(g, out, base); this.g.add(g); return g;
  }
  point(i, av, d) { const R = this.route, j = clamp(i + Math.round(av / STEP), 0, R.N - 1); const x = R.X[j] - Math.sin(R.TH[j]) * d, z = R.Z[j] + Math.cos(R.TH[j]) * d; return [x, this.hauteur(x, z), z, -R.TH[j]]; }
  /** Point sur l'accotement, à e mètres du bord. */
  bord(i, c, e) { const R = this.route, p = this.point(i, 0, c * (R.HW[i] + e)); p[1] = this.aire(i) > 5 ? R.Y[i] - 0.03 * e : Math.max(p[1], R.Y[i] + talus(e)); return p; }
  poser(l) {
    if (l.k === 'site') return this.site(l);
    const R = this.route, i = l.i, base = { x: R.X[i], y: R.Y[i], z: R.Z[i] }, g = new T.Group(), out = [], r = (k) => hash2(i, k, 31), biv = l.k === 'bivouac', passage = l.t[0] === 'P'; g.userData = base;
    const E = R.HW[i] * 2 + 7, coul = biv ? '#1f6f8b' : '#ff5a1f', arche = new T.Group(), mat = eclairer(new T.MeshStandardMaterial({ color: coul, roughness: 0.55 })), gris = eclairer(new T.MeshStandardMaterial({ color: '#c9ced0', roughness: 0.4, metalness: 0.5 }));
    const tex = toile(1024, 128, (x, w, hh) => { x.fillStyle = coul; x.fillRect(0, 0, w, hh); x.fillStyle = 'rgba(0,0,0,.18)'; for (let k = 0; k < 9; k++) { x.beginPath(); x.moveTo(k * 26, 0); x.lineTo(k * 26 + 13, 0); x.lineTo(k * 26 - 27, hh); x.lineTo(k * 26 - 40, hh); x.fill(); x.beginPath(); x.moveTo(w - k * 26, 0); x.lineTo(w - k * 26 - 13, 0); x.lineTo(w - k * 26 - 53, hh); x.lineTo(w - k * 26 - 40, hh); x.fill(); } x.fillStyle = '#fff'; x.fillRect(0, 0, w, 7); x.fillRect(0, hh - 7, w, 7); x.font = 'italic 800 84px "Arial Narrow",Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(l.t, w / 2, 68, w - 360); });
    const toileLum = eclairer(new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: 0.6 * (this.nuit ?? 0) })); g.userData.lum = toileLum; // banderole éclairée la nuit
    const ajout = (geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; arche.add(o); return o; };
    for (const c of [-1, 1]) { for (const a of [-0.42, 0.42]) for (const b of [-0.42, 0.42]) ajout(new T.CylinderGeometry(0.06, 0.06, 7.4, 6), gris, a, 3.5, (c * E) / 2 + b); for (let k = 0; k < 6; k++) for (const b of [-0.42, 0.42]) { const o = ajout(new T.CylinderGeometry(0.035, 0.035, 1.35, 5), gris, 0, 0.9 + k * 1.05, (c * E) / 2 + b); o.rotation.z = k % 2 ? 0.75 : -0.75; } ajout(new T.BoxGeometry(1.5, 0.7, 1.5), mat, 0, 0.2, (c * E) / 2); ajout(new T.BoxGeometry(0.06, 3.4, 1.05), mat, 0.5, 3.4, (c * E) / 2); }
    ajout(new T.BoxGeometry(0.95, 1.7, E + 1.6), [toileLum, toileLum, mat, mat, mat, mat], 0, 6.7, 0); arche.rotation.y = -R.TH[i]; g.add(arche);
    const K = ['#e4572e', '#2f7fb8', '#f2c14e', '#f3f0e6', '#5aa469', '#7a4f9a', '#28323a'], nb = biv ? 60 : passage ? 30 : 110;
    for (let k = 0; k < nb; k++) { const c = r(k) < 0.5 || biv ? -1 : 1, av = Math.round((r(k + 200) - 0.5) * 14) * 5, j = clamp(i + av / STEP, 0, R.N - 1), p = this.point(j, 0, c * (R.HW[j] + 4.4 + r(k + 400) * 3.6)); p[0] += (r(k + 900) - 0.5) * 4.4 * Math.cos(R.TH[j]); p[2] += (r(k + 900) - 0.5) * 4.4 * Math.sin(R.TH[j]); out.push([['perso', 'persoBras', 'persoBras', 'persoPhoto'][Math.floor(r(k + 500) * 4)], p[0], p[1], p[2], c > 0 ? Math.PI - R.TH[j] : -R.TH[j], 0.92 + r(k + 700) * 0.16, K[Math.floor(r(k + 800) * 7)]]); }
    for (let a = -8; a < 8; a++) for (const c of biv ? [-1] : [-1, 1]) { const j = clamp(i + a, 0, R.N - 2), p = this.bord(j, c, 3.2); out.push(['banderole', p[0], p[1], p[2], Math.PI / 2 - R.TH[j], 1, [coul, '#f3efe2', '#28323a'][(a + 8) % 3]]); }
    for (let a = -3; a <= 3; a++) for (const c of [-1, 1]) if (a) { const j = clamp(i + a * 4, 0, R.N - 1), p = this.bord(j, c, biv && c > 0 ? 7.5 : 3.7); out.push(['drapeau', p[0], p[1], p[2], -R.TH[j] + Math.PI, 1, K[(a + 3 + (c > 0 ? 2 : 0)) % 7]]); }
    if (biv) for (let k = 0; k < 14; k++) {
      const av = -110 + k * 16, P = (c, a, d, rot, e, k_) => { const q = this.point(i, a, d); out.push([c, q[0], q[1], q[2], q[3] + rot, e, k_]); }, W = R.HW[i], t = [coul, '#ff5a1f', '#e2b33c', '#5aa469', '#a33b5a'][k % 5];
      P('tente', av, W + 12.5, Math.PI, 1, t); if (k % 2) P('camion', av, W + 22, 0.1, 1, t); else P(k % 4 ? 'citerne' : 'break', av, W + 21, 0, 1, '#d8d3c5'); P('pneus', av + 5, W + 10.2, 0, 1); P('baril', av + 5, W + 13, 0, 1, '#4d6b78'); P('chaise', av - 5, W + 9.6, Math.PI + 0.4, 1, t); if (k % 2 === 0) P('lampadaire', av + 5, W + 9, Math.PI / 2, 1); if (k % 2) P('tenteDome', av, W + 29, Math.PI + r(k), 1, t); if (k % 5 === 2) P('barnum', av, W + 34, 0, 1, t);
      for (let e = 0; e < 2; e++) P(e ? 'persoPhoto' : 'perso', av + 5 * e, W + 8.6 + e, Math.PI + (r(k + e) - 0.5) * 2, 1, '#ff8a4c');
    } else for (let k = 0; k < (passage ? 2 : 6); k++) { const c = k % 2 ? 1 : -1, p = this.point(i, -30 + Math.floor(k / 2) * 25, c * (R.HW[i] + 13)); if (this.libre(p[0], p[2], 2, i)) out.push(['barnum', ...p, 1, K[k]]); const q = this.point(i, -18 + Math.floor(k / 2) * 25, c * (R.HW[i] + 17)); if (this.libre(q[0], q[2], 2.5, i)) out.push([k % 3 ? 'quatrequatre' : 'camion', ...q, 1, K[k + 1]]); }
    this.assembler(g, out, base); this.g.add(g); return g;
  }
  /** Mobilier de bord de route, par tranche de 250 m : balises, panneaux, clôtures, glissières, poteaux, gués. */
  baliser(n) {
    const R = this.route, a = n * 50, b = Math.min(R.N - 1, a + 50); if (a < 0 || a >= R.N) return null; const base = { x: R.X[a], y: R.Y[a], z: R.Z[a] }, g = new T.Group(), out = []; g.userData = base; const mid = (a + b) >> 1, bio = BIOMES[R.BI[mid]].id;
    for (let i = a; i < b; i += 10) for (const c of [-1, 1]) if (!this.aire(i)) out.push(['balise', ...this.bord(i, c, 1.7)]);
    for (let i = a; i < b; i += 2) if (Math.abs(R.K[i]) > 0.021 && !this.aire(i)) { const c = -Math.sign(R.K[i]), p = this.bord(i, c, 2.3); p[3] += c < 0 ? 0 : Math.PI; out.push(['fleche', ...p]); }
    for (let i = a; i < b; i++) if (i % 200 === 0 && i) { const p = this.bord(i, 1, 2.7); p[3] += Math.PI; out.push(['borne', ...p]); }
    for (const d of this.dansTranche(R.dangers, a, b)) for (let k = 0; k < d.niveau; k++) { const p = this.bord(clamp(Math.round(d.s / STEP) - 13 - k, 0, R.N - 1), Math.sign(d.c || 1), 2.4); p[3] += Math.PI; out.push(['danger', ...p]); }
    for (const d of this.dansTranche(R.nav, a, b)) { const p = this.bord(Math.round(d.s / STEP), d.diff > 0.5 ? 1 : -1, 3.2); p[3] += Math.PI; out.push(['direction', ...p]); }
    // Éléments continus : une travée par pas de 5 m, ajustée à la longueur et à la pente réelles
    const travee = (cle, i, c, e) => { const p = this.bord(i, c, e), q = this.bord(i + 1, c, e), dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz); if (l < 1 || l > 9) return; const mx = (p[0] + q[0]) / 2, mz = (p[2] + q[2]) / 2; if (e > 5 && (!this.libre(mx, mz, 1.5, i) || this.sites.some((s) => Math.abs(s.i - i) < 12 && s.c === c))) return; out.push([cle, p[0], p[1], p[2], Math.atan2(-dz, dx), [Math.hypot(l, q[1] - p[1]) / 5, 1, 1], undefined, Math.atan((q[1] - p[1]) / l)]); };
    for (let i = a; i < b; i++) {
      if (this.aire(i) || Math.abs(R.Y[i + 1] - R.Y[i]) > 1.2) continue; const loin = this.lieux.slice(0, 40).some((l) => l.k !== 'site' && Math.abs(l.i - i) < 24); if (loin) continue;
      for (const c of [-1, 1]) {
        const rg = noise1((i * STEP) / 700 + c * 90, R.seed + 71);
        if (bio === 'montagne' && i % 1 === 0) { const j = i - (i % 6), v = this.point(j, 0, c * (R.HW[j] + 15)); if (v[1] < R.Y[j] - 1.9) { travee(R.SF[i] === 5 || rg > 0 ? 'rail' : 'muret', i, c, 3); continue; } }
        if ((bio === 'plaine' && rg > -0.1) || (bio === 'foret' && rg > 0.42) || (bio === 'savane' && rg > 0.5)) travee('cloture', i, c, 6.8); else if ((bio === 'plaine' && rg < -0.4) || (bio === 'oued' && rg > 0.35) || (bio === 'montagne' && rg > 0.35)) travee('muret', i, c, 6.4);
      }
    }
    // Ligne électrique, avec ses câbles
    const fils = [], ligne = (i) => { const q = BIOMES[R.BI[i]].id; return (q === 'plaine' || q === 'piste' || q === 'montagne' || q === 'chott' || q === 'oued') && noise1((i * STEP) / 5200, R.seed + 72) > (q === 'plaine' ? -0.35 : 0.1) && !this.aire(i); };
    const pot = (i) => { const c = noise1((i * STEP) / 9000, 73) > 0 ? 1 : -1; if (!ligne(i)) return null; const p = this.point(i, 0, c * (R.HW[i] + 10.5)); return this.libre(p[0], p[2], 4, i) ? { p, c } : null; };
    for (let i = a; i < b && i + 10 < R.N; i += 10) { const A = pot(i), B = pot(i + 10); if (!A) continue; out.push(['poteau', ...A.p]); if (!B || B.c !== A.c) continue; const dz = [-0.95, 0, 0.95]; for (const o of dz) { const E = [A.p, B.p].map((p, k) => { const th = R.TH[i + k * 10]; return [p[0] - Math.sin(th) * o - base.x, p[1] + 8.05 - base.y, p[2] + Math.cos(th) * o - base.z]; }); for (let k = 0; k < 6; k++) for (const u of [k / 6, (k + 1) / 6]) fils.push(lerp(E[0][0], E[1][0], u), lerp(E[0][1], E[1][1], u) - 3.4 * u * (1 - u), lerp(E[0][2], E[1][2], u)); } }
    if (fils.length) { const f = new T.BufferGeometry(); f.setAttribute('position', new T.Float32BufferAttribute(fils, 3)); g.add(new T.LineSegments(f, this.mFil)); }
    for (const d of this.dansTranche(R.dangers, a, b)) if (d.forme === 'gue') g.add(this.eau(d, base)); else if (d.forme !== 'pont') g.add(this.obstacle(d, base));
    const sil = this.sillons(a, b, base); if (sil) g.add(sil);
    this.assembler(g, out, base); this.g.add(g); return g;
  }
  /** Ornières creusées par les voitures déjà passées : deux sillons sombres le long de la trajectoire, d'autant plus marqués qu'ils ralentissent. */
  sillons(a, b, base) {
    const R = this.route, v = this.vie; if (!v?.passees) return null; const c = { hum: v.hum, passees: v.passees(a * STEP) }, P = [], K = [], U = [], I = [], H = [0.45, 0.4, 0.32];
    for (const cote of [-0.85, 0.85]) for (let i = a; i <= b; i++) {
      const f = this.aire(i) || dangerEn(R, i) ? 0 : creux(R.SF[i], c) * 7.5, coul = COUL_ROUTE[R.SF[i]], n = P.length / 3;
      for (const [e, o] of [[-0.42, 0], [-0.16, 1], [0.16, 1], [0.42, 0]]) { const d = clamp(R.LINE[i] + cote + e + 0.12 * noise1(i / 3, 17 + cote), -R.HW[i], R.HW[i]), p = this.chaussee(i * STEP, d); P.push(p[0] - base.x, p[1] + (o ? 0.008 : 0.02) - base.y, p[2] - base.z); U.push(d / 10, ((i - a) * STEP) / 10); for (let q = 0; q < 3; q++) K.push(coul[q] * H[q] * (0.85 + 0.3 * hash2(i, q, 5))); K.push(o * Math.min(0.85, f)); }
      if (i < b) for (let j = 0; j < 3; j++) I.push(n + j, n + j + 1, n + j + 4, n + j + 1, n + j + 5, n + j + 4);
    }
    if (!K.some((x, k) => k % 4 === 3 && x > 0.03)) return null;
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(K, 4)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new T.Mesh(g, this.mObst); m.receiveShadow = true; m.renderOrder = 1; return m;
  }
  dansTranche(l, a, b) { return l.filter((d) => d.s >= a * STEP && d.s < b * STEP); }
  gue(s) { const D = (this.gues ??= this.route.dangers.filter((d) => /gué/i.test(d.type))); let a = 0, b = D.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (D[m].s <= s) a = m; else b = m - 1; } return D[a] && s >= D[a].s && s < D[a].s + Math.max(D[a].len, 12); }
  /** Point de la chaussée à la distance s et à l'écart d : même interpolation que la position des voitures. */
  chaussee(s, d) {
    const R = this.route, i = clamp(Math.floor(s / STEP), 0, R.N - 2), u = s / STEP - i, th = lerp(R.TH[i], R.TH[i + 1], u), q = Math.min(1, Math.abs(d) / lerp(R.HW[i], R.HW[i + 1], u));
    return [lerp(R.X[i], R.X[i + 1], u) - Math.sin(th) * d, lerp(R.Y[i], R.Y[i + 1], u) + (q < 0.5 ? 0.03 - 0.08 * q : 0.02 * q - 0.02), lerp(R.Z[i], R.Z[i + 1], u) + Math.cos(th) * d];
  }
  /** Danger dessiné sur la chaussée, avec le relief exact que rencontrent les suspensions : creux sombres, crêtes claires. */
  obstacle(d, base) {
    const R = this.route, i = Math.round(d.s / STEP), hw = R.HW[i], g = new T.Group(), A = 0.05 + 0.035 * d.niveau, w = d.w ? d.w / 2 : hw, c0 = d.c ?? 0, pu = this.q.mobile ? 0.5 : 0.28, pd = this.q.mobile ? 0.4 : 0.24, nu = Math.ceil(d.len / pu), nd = Math.ceil((2 * w) / pd), P = [], K = [], U = [], I = [], T0 = COUL_ROUTE[R.SF[i]], ral = d.type === 'Ralentisseur';
    const fonce = { ornieres: 0.2, nids: 0.12, saignee: 0.2, affaisse: 0.22, pierres: 0.66, sable: 1.2, bosse: 0.72, marche: 0.55, racines: 0.6 }[d.forme], clair = { sable: 1.6, bosse: 1.5, marche: 1.4 }[d.forme] ?? 1.3, teinte = { sable: COUL_ROUTE[0], racines: C('#6b4a30') }[d.forme];
    for (let a = 0; a <= nu; a++) for (let b = 0; b <= nd; b++) {
      const u = (a / nu) * d.len, e = c0 + (b / nd - 0.5) * 2 * w, h = reliefDanger(d, u, e), p = this.chaussee(d.s + u, e); P.push(p[0] - base.x, p[1] + h + 0.012 - base.y, p[2] - base.z); U.push(e / 10, ((d.s % 250) + u) / 10);
      const bord = smooth(0, 0.45, w - Math.abs(e - c0)) * smooth(0, 0.6, Math.min(u, d.len - u)), n = 0.9 + 0.2 * hash2(a, b, d.k), m = d.len / 2;
      // Les formes en travers ne marquent que près d'elles-mêmes ; les autres salissent toute leur emprise
      const pres = d.forme === 'saignee' ? smooth(1.7, 0.7, Math.abs(u - m - 0.12 * e)) : d.forme === 'bosse' ? smooth(0, 0.25, h / A) : d.forme === 'marche' ? smooth(m - 1.1, m - 0.8, u) * (1 - smooth(m + 0.4, d.len, u)) : d.forme === 'racines' ? smooth(0.08, 0.4, h / A) : 1;
      const f = lerp(fonce, clair * 1.08, d.forme === 'marche' ? smooth(m - 0.45, m - 0.25, u) : clamp(h / (A * (d.forme === 'bosse' ? 1.5 : 1)), 0, 1)) * n, bande = ral && h > A * 0.25 ? (Math.floor((e + 50) / 0.7) % 2 ? C('#e9b92c') : C('#26282a')) : null;
      for (let q = 0; q < 3; q++) K.push(bande ? bande[q] : (teinte ? teinte[q] : T0[q]) * f); K.push(bord * pres * (d.forme === 'pierres' ? 0.6 : 0.95));
      if (a < nu && b < nd) { const q = a * (nd + 1) + b; I.push(q, q + 1, q + nd + 1, q + 1, q + nd + 2, q + nd + 1); }
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(K, 4)); geo.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); geo.setIndex(I); geo.computeVertexNormals(); const m = new T.Mesh(geo, this.mObst); m.receiveShadow = true; m.renderOrder = 1; g.add(m);
    if (d.forme === 'pierres' || d.forme === 'affaisse') {
      const n = Math.round(d.len * w * (d.forme === 'pierres' ? 0.9 : 0.3)), S = [], Q = [], rond = d.type === 'Galets', src = new T.IcosahedronGeometry(1, rond ? 1 : 0).attributes.position, gris = C(rond ? '#b9b0a2' : '#8d7b6b');
      for (let k = 0; k < n; k++) { const r = (j) => hash2(k, j, d.k + 31), u = r(1) * d.len, e = c0 + (r(2) - 0.5) * 2 * (w - 0.15), t = (0.05 + 0.1 * r(3) ** 2) * (0.8 + 0.3 * d.niveau), p = this.chaussee(d.s + u, e), h = reliefDanger(d, u, e), a = r(4) * 6.28, co = Math.cos(a), si = Math.sin(a), f = 0.75 + 0.5 * r(5);
        for (let v = 0; v < src.count; v++) { const x = src.getX(v) * t * 1.25, y = src.getY(v) * t * 0.8, z = src.getZ(v) * t; S.push(p[0] - base.x + x * co - z * si, p[1] - base.y + h + y + t * 0.25, p[2] - base.z + x * si + z * co); Q.push(gris[0] * f, gris[1] * f, gris[2] * f); } }
      const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(S, 3)); q.setAttribute('color', new T.Float32BufferAttribute(Q, 3)); q.computeVertexNormals(); const x = new T.Mesh(q, this.mPierre); x.castShadow = x.receiveShadow = true; g.add(x);
    }
    return g;
  }
  eau(d, base) {
    const niv = 0.3 * (this.vie?.crue ?? 0); // l'eau monte avec la crue et déborde sur les bords
    const R = this.route, i0 = Math.round(d.s / STEP) - 1, n = Math.max(3, d.len / STEP) + 1, P = [], U = [], I = [];
    for (let k = 0; k <= n; k++) { const i = clamp(i0 + k, 0, R.N - 1), sx = -Math.sin(R.TH[i]), sz = Math.cos(R.TH[i]); for (let j = 0; j <= 4; j++) { const e = (j / 4 - 0.5) * 2 * (R.HW[i] + 2.6 + 4 * niv), h = Math.abs(e) > R.HW[i] ? talus(Math.abs(e) - R.HW[i]) : 0; P.push(R.X[i] + sx * e - base.x, R.Y[i] + (niv > 0.03 ? (k === 0 || k === n || j === 0 || j === 4 ? -0.12 : 0.045 + niv) : h + 0.045) - base.y, R.Z[i] + sz * e - base.z); U.push(j / 4, k / n); if (k < n && j < 4) { const q = k * 5 + j; I.push(q, q + 1, q + 5, q + 1, q + 6, q + 5); } } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new T.Mesh(g, niv > 0.12 ? this.mCrue : this.mEau); m.receiveShadow = true; return m;
  }

  // ---- Ciel et lumière ----
  ciel() {
    this.uC = { haut: { value: new T.Color() }, bas: { value: new T.Color() }, soleil: { value: new T.Vector3(0, 1, 0) }, lune: { value: new T.Vector3(0, -1, 0) }, halo: { value: new T.Color() }, feu: { value: new T.Color() }, nuit: { value: 0 }, nuages: { value: 0.3 }, temps: { value: 0 }, bouche: { value: 0 }, rid: { value: LOINTAINS.map(() => new T.Vector4(1, 0, 0.3, 0)) } };
    this.dome = new T.Mesh(new T.SphereGeometry(17000, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: this.uC, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 haut,bas,soleil,lune,halo,feu;uniform float nuit,nuages,temps,bouche;uniform vec4 rid[${LOINTAINS.length}];varying vec3 d;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){return .5*n(p)+.25*n(p*2.1)+.15*n(p*4.3)+.1*n(p*8.7);}
      // Étoiles : une par case d'une carte du ciel, de taille constante à l'écran
      float etoiles(vec3 v,float g,float s){vec2 p=v.xz/(1.+v.y)*g,i=floor(p),f=fract(p)-.5;float r=h(i);if(r<s)return 0.;vec2 c=(vec2(h(i+7.),h(i+13.))-.5)*.7;float t=max(length(fwidth(p)),.05);return smoothstep(t*1.3,0.,length(f-c))*pow((r-s)/(1.-s),3.)*(.75+.25*sin(temps*3.+r*900.));}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(bas,haut,1.-exp(-y*4.2));float s=dot(v,soleil);
      // Lever et coucher : l'horizon s'embrase du côté du soleil et rosit en face
      float cote=.5+.5*dot(normalize(v.xz+1e-4),normalize(soleil.xz+1e-4));c=mix(c,feu*mix(vec3(.62,.5,.78),vec3(1.25,1.,.8),cote*cote),clamp(dot(feu,vec3(1.)),0.,1.)*exp(-y*mix(9.,3.6,cote))*(.35+.6*cote));
      float sp=max(s,0.);c+=halo*(pow(sp,10.)*.28+pow(sp,90.)*.55)*(1.-nuages*.7);c+=vec3(1.,.9,.74)*smoothstep(.99955,.99985,s)*14.*(1.-nuages)*(1.-nuit);
      float k=0.;if(v.y>.015){vec2 p=v.xz/(v.y+.12)*1.4+temps*.004;k=smoothstep(.78-nuages*.5,1.02-nuages*.42,fb(p)+.12);float bord=k*(1.-k)*4.;
      vec3 nu=mix(bas*1.12+.06*(1.-nuit),haut*.45+bas*.5,k*.7)+halo*(bord*pow(sp,3.)*.9+.06);nu=mix(nu,feu*1.15+bas*.2,clamp(dot(feu,vec3(1.)),0.,1.)*.55*exp(-y*2.5));k*=smoothstep(.015,.16,v.y)*.88;c=mix(c,nu,k);}
      // Averses au loin : une base de nuage sombre et ses rideaux de pluie, là où il pleut vraiment
      vec2 hz=normalize(v.xz+1e-5);for(int i=0;i<${LOINTAINS.length};i++){vec4 r=rid[i];if(r.w<.02)continue;float da=acos(clamp(dot(hz,r.xy),-1.,1.)),cx=hz.x*r.y-hz.y*r.x,al=(da+.25*(n(vec2(cx*9.,y*7.+r.x*9.))-.5)*r.z)/r.z;if(al>1.)continue;
      float ba=.17+.05*n(vec2(cx*14.,r.x*5.)),st=.55+.45*n(vec2((cx+y*.25)*46.+temps*.05,y*2.)),ri=smoothstep(1.,.45,al)*smoothstep(ba+.03,ba-.05,y)*st*.72,nb=smoothstep(1.,.3,al)*smoothstep(ba-.05,ba+.02,y)*smoothstep(ba+.24,ba+.03,y)*.85;c=mix(c,mix(bas,haut,.35)*mix(vec3(.42,.46,.52),vec3(.6),nuit),clamp(ri+nb,0.,1.)*r.w);}
      if(nuit>.02&&v.y>0.){float vis=nuit*nuit*(1.-k)*(1.-nuages*.8)*smoothstep(.02,.22,v.y);float voie=exp(-pow(dot(v,normalize(vec3(.55,.35,-.75)))*4.2,2.));c+=vis*(vec3(.85,.9,1.)*(etoiles(v,70.,.55)*1.5+etoiles(v,150.,.72)*.7)+vec3(.035,.042,.07)*voie*(.4+1.2*fb(v.xz*9.+v.y*4.)));}
      float dl=dot(v,lune);if(dl>.98){float r=acos(min(dl,1.))/.019;vec3 e=normalize(cross(lune,vec3(0.,1.,0.)));float t=dot(v-lune,e)/.019;float ph=smoothstep(-.42,-.2,t+.12*(1.-r*r));c+=nuit*(1.-k*.75)*(smoothstep(1.,.93,r)*ph*vec3(1.5,1.52,1.45)*(.72+.4*n((v.xz+v.y)*160.))+vec3(.16,.2,.3)*exp(-max(r-1.,0.)*.75));}
      c=mix(c,bas,bouche*exp(-y*y*22.));gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` }));
    this.dome.frustumCulled = false; this.scene.add(this.dome);
    this.soleil = new T.DirectionalLight('#fff', 3); this.soleil.castShadow = this.q.ombres; const sh = this.soleil.shadow; sh.mapSize.setScalar(this.q.mobile ? 1024 : this.q.beau ? 4096 : 2048); const e = this.q.mobile ? 38 : this.q.beau ? 95 : 60; Object.assign(sh.camera, { left: -e, right: e, top: e, bottom: -e, near: 10, far: 420 }); sh.bias = -0.0006; sh.normalBias = 0.06;
    this.hemi = new T.HemisphereLight('#bcd', '#876', 1); this.g.add(this.soleil, this.soleil.target, this.hemi); this.scene.fog = new T.FogExp2('#ccc', 0.0002);
  }
  /** Averses visibles à l'horizon : le temps qu'il fait en ce moment plus loin sur la route, comme on le verrait depuis la voiture. */
  rideaux(m, dt) {
    this.tR = (this.tR ?? 0) - dt; const V = this.uC.rid.value, R = this.route; if (this.tR <= 0 || !this.rid) { this.tR = 2; this.rid = LOINTAINS.map((km) => { const s = this.s0 + km * 1000; if (s < 0 || s > R.total) return null; const i = clamp(Math.round(s / STEP), 0, R.N - 1), x = R.X[i] - this.ox, z = R.Z[i] - this.oz, d = Math.hypot(x, z); return d < 2500 ? null : { x: x / d, z: z / d, l: clamp(4200 / d, 0.16, 0.6), f: smooth(0.12, 0.5, meteo(R, s, this.heure ?? m.heure, aM).pluie) }; }); }
    this.rid.forEach((r, k) => { const v = V[k], f = r ? r.f * (1 - smooth(0.1, 0.4, m.pluie)) * (1 - Math.max(m.brume ?? 0, m.sable ?? 0)) : 0; if (r && v.w < 0.03) v.set(r.x, r.z, r.l, v.w); else if (r) { v.x += (r.x - v.x) * Math.min(1, dt); v.y += (r.z - v.y) * Math.min(1, dt); const n = Math.hypot(v.x, v.y) || 1; v.x /= n; v.y /= n; } v.w += (f - v.w) * Math.min(1, dt * 1.5); });
  }
  lumiere(m, dt) {
    const jour = 1 - m.nuit, bas = clamp(1 - Math.abs(m.soleil - 0.06) / 0.4, 0, 1), couv = clamp(m.nuages * 0.55 + m.pluie * 0.5, 0, 1), mix = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
    const haut = mix('#060d24', '#1d62b4', jour).lerp(new T.Color('#2f4680'), bas * 0.55 * jour).lerp(mix('#080b12', '#74838d', jour), couv * 0.72), hor = mix('#152244', '#a9cbe0', jour).lerp(new T.Color('#c98f78'), bas * 0.5 * Math.sqrt(jour)).lerp(mix('#0d1118', '#a0a8ab', jour), couv * 0.72);
    // Brouillard et sable en suspension : le ciel et l'horizon prennent leur couleur, la vue se bouche
    const brume = m.brume ?? 0, sable = m.sable ?? 0; if (brume > 0) { const g = mix('#141a22', '#c3cbcc', jour); haut.lerp(g, brume * 0.9); hor.lerp(g, brume); } if (sable > 0) { const g = mix('#1c150e', '#c79a62', jour); haut.lerp(g, sable * 0.85); hor.lerp(g, sable); }
    // Éclairs : brefs, irréguliers, seulement sous les gros orages
    this.eclair = Math.max(0, (this.eclair ?? 0) - dt * 5); if (m.pluie > 0.72 && Math.random() < dt * 0.09) this.eclair = 1;
    if (this.eclair > 0) haut.lerp(new T.Color('#c9d6ff'), this.eclair * 0.5);
    const voile = Math.max(brume, sable), S = this.uC; S.haut.value.copy(haut); S.bas.value.copy(hor); S.nuit.value = m.nuit; S.nuages.value = couv * (1 - voile); S.temps.value += dt; S.bouche.value = smooth(0.1, 0.7, m.pluie); S.halo.value.set(bas > 0.02 ? '#ffb877' : '#ffe2b0').lerp(new T.Color('#ff8a3c'), bas).multiplyScalar(jour * 0.8);
    S.feu.value.set('#ff8443').multiplyScalar(bas ** 1.4 * smooth(-0.3, -0.02, m.soleil) * (1 - 0.8 * couv) * (1 - voile) * 0.75);
    // Le soleil traverse le ciel le jour, la lune la nuit ; l'éclairage passe de l'un à l'autre quand les deux sont faibles
    const az = ((m.heure - 6) / 14) * Math.PI, el = clamp(m.soleil * 1.05, 0.09, 0.97), aLune = Math.PI * (0.12 + 0.076 * ((m.heure + 4) % 24)), eLune = 0.28 + 0.4 * Math.sin(clamp(((m.heure + 4) % 24) / 10, 0, 1) * Math.PI), luneux = m.nuit > 0.9;
    const pointe = (a, e, v) => v.set(Math.cos(a), 0, 0.55).normalize().multiplyScalar(Math.sqrt(1 - e * e)).setY(e); pointe(aLune, eLune, S.lune.value); pointe(az, clamp(m.soleil * 1.05, -0.97, 0.97), S.soleil.value); const dir = pointe(luneux ? aLune : az, luneux ? eLune : el, new T.Vector3()), relais = smooth(0, 0.09, Math.abs(m.nuit - 0.9));
    this.soleil.position.copy(dir).multiplyScalar(200).add(this.soleil.target.position); this.soleil.color.copy(mix('#8fa9e6', '#fff0d8', jour)).lerp(new T.Color('#ff8f45'), bas * Math.sqrt(jour) * 0.75); this.soleil.intensity = lerp(0.75, 4.2, jour) * relais * (1 - couv * 0.74) * (1 - 0.65 * voile);
    this.hemi.color.copy(hor).lerp(haut, 0.4); this.hemi.groundColor.copy(mix('#161b2a', '#94785a', jour)); this.hemi.intensity = lerp(3.4, 1.95, jour) * (1 + couv * 0.75 + voile * 0.4) + this.eclair * 3; U.solC.value.copy(this.soleil.color).multiplyScalar(this.soleil.intensity * 0.32); this.dirSoleil = dir;
    this.scene.fog.color.copy(hor); this.scene.fog.density = lerp(0.00013, 0.0011, m.pluie) + 0.0075 * brume ** 1.5 + 0.006 * sable ** 1.5; this.scene.background = null; this.humide = m.humide; for (const x of [this.mSol, ...this.mRoute, this.mLoin]) x.color.setScalar(1 - 0.3 * m.humide); U.hum.value = m.humide; U.eau.value = m.pluie; U.tps.value = S.temps.value % 3600; U.cielH.value.copy(haut); U.cielB.value.copy(hor); this.rideaux(m, dt); const O = this.ombres.u; O.sol.value.copy(dir); O.force.value = 0.5 * clamp(this.soleil.intensity / 3, 0, 1) * (1 - couv * 0.6); this.derive = (this.derive ?? 0) + dt * (3 + 14 * (m.vent ?? 0.3)); ombrer(this.q.mobile ? 0 : 0.62 * jour * smooth(0.08, 0.3, couv) * smooth(0.95, 0.55, couv) * smooth(0, 0.2, m.soleil), this.ox, this.oz, this.derive * Math.cos(m.dir ?? 0), this.derive * Math.sin(m.dir ?? 0));
    this.uV.vent.value = 0.35 + (m.vent ?? 0.3) * 1.1; this.uV.temps.value = (this.uV.temps.value + dt) % 3600; this.mLum.color.set('#26343a').lerp(aN.set('#ffcf86').multiplyScalar(2.6), smooth(0.25, 0.7, m.nuit)); this.mPool.opacity = 0.4 * m.nuit; this.nuit = m.nuit; for (const g of this.poses.values()) if (g?.userData.lum) g.userData.lum.emissiveIntensity = 0.6 * m.nuit; this.mEau.envMapIntensity = 0.05 + 0.5 * jour; this.mRoute[1].roughness = 0.88 - 0.5 * m.humide;
  }

  // ---- Mise à jour autour du point regardé ----
  maj(x, y, z, i, immediat) {
    this.ox = x; this.oy = y; this.oz = z; const Q = []; const cx = Math.floor(x / TUILE), cz = Math.floor(z / TUILE), r = Math.ceil(RAYON / TUILE);
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const d = Math.hypot(a, b) * TUILE; if (d > RAYON) continue; const k = `${cx + a},${cz + b}`; if (!this.tuiles.has(k)) Q.push([d, () => { this.tuiles.set(k, this.tuile(cx + a, cz + b, TUILE, false)); this.sale = true; }]); }
    const lx = Math.floor(x / LOIN), lz = Math.floor(z / LOIN), lr = Math.ceil(RLOIN / LOIN); for (let a = -lr; a <= lr; a++) for (let b = -lr; b <= lr; b++) { const d = Math.hypot(a, b) * LOIN; if (d > RLOIN) continue; const k = `${lx + a},${lz + b}`; if (!this.loin.has(k)) Q.push([300 + d / 6, () => this.loin.set(k, this.tuile(lx + a, lz + b, LOIN, true))]); }
    const n = Math.floor(i / 50); for (let a = -8; a <= 8; a++) { const k = n + a; if (k < 0 || k * 50 >= this.route.N - 1 || this.rubans.has(k)) continue; Q.push([Math.abs(a) * 120, () => this.rubans.set(k, [this.ruban(k), Math.abs(a) <= 5 ? this.baliser(k) : null])]); }
    for (const [k, v] of this.rubans) { if (Math.abs(k - n) > 10) { this.oter(v[0]); this.oter(v[1]); this.rubans.delete(k); } else if (!v[1] && Math.abs(k - n) <= 4) v[1] = this.baliser(k); }
    for (const l of this.lieux) { const d = Math.abs(l.i - i) * STEP; const v = l.k !== 'site' ? 1700 : l.type === 'eoliennes' ? 1500 : this.q.mobile ? 420 : 800; if (d < v && !this.poses.has(l)) Q.push([d, () => this.poses.set(l, this.poser(l))]); else if (d > v + 450 && this.poses.has(l)) { this.oter(this.poses.get(l)); this.poses.delete(l); } }
    Q.sort((a, b) => a[0] - b[0]); const fin = performance.now() + (immediat ? 900 : 7); for (const [, f] of Q) { f(); if (performance.now() > fin) break; }
    for (const [M, lim, t] of [[this.tuiles, RAYON + 500, TUILE], [this.loin, RLOIN + 4000, LOIN]]) for (const [k, m] of M) if (Math.hypot(m.userData.x + t / 2 - x, m.userData.z + t / 2 - z) > lim) { this.oter(m); M.delete(k); this.sale = true; }
    if (this.px === undefined || (this.ox - this.px) ** 2 + (this.oz - this.pz) ** 2 > 700) this.sale = true;
    if (this.sale && (!this.tPlante || performance.now() - this.tPlante > 400 || immediat)) { this.sale = false; this.tPlante = performance.now(); this.replanter(); }
    this.horizon.maj(x, y, z); if (this.px !== undefined) this.ombres.m.position.set(this.px - x, this.py - y, this.pz - z);
    const pos = (o) => o?.position.set(o.userData.x - x, o.userData.y - y, o.userData.z - z);
    for (const m of this.tuiles.values()) pos(m); for (const m of this.loin.values()) pos(m); for (const v of this.rubans.values()) { pos(v[0]); pos(v[1]); } for (const g of this.poses.values()) pos(g);
    if (this.px !== undefined) for (const d of Object.values(this.decor)) for (const o of [d.pres, d.loin]) o?.position.set(this.px - x, this.py - y, this.pz - z);
    return Q.length;
  }
  /** Mouvements d'ambiance : pales, oiseaux, hélicoptère de la télévision au-dessus de la voiture suivie. */
  animer(dt, now, p, avecHelico) {
    for (const m of this.tournants) m.rotation.x += dt * m.userData.vit * (0.5 + this.uV.vent.value);
    const t = now * 0.001, o = (this.oAide ??= new T.Object3D()), k = Math.floor(p.s / 1400), cx = (hash2(k, 1, 8) - 0.5) * 160, cz = (hash2(k, 2, 8) - 0.5) * 160; this.oiseaux.visible = (this.nuit ?? 0) < 0.4 && hash2(k, 3, 8) < 0.65;
    if (this.oiseaux.visible) { for (let i = 0; i < 16; i++) { const a = t * 0.22 + i * 0.09 + (i % 3) * 0.05, r = 55 + (i % 4) * 5; o.position.set(cx + Math.cos(a) * r, 34 + (i % 5) * 1.6 + Math.sin(t * 0.7 + i) * 1.5, cz + Math.sin(a) * r); o.rotation.set(0, -a - Math.PI / 2, 0); o.scale.set(0.8, 1.2 * Math.sin(t * 7 + i * 1.3) * (Math.sin(t * 0.5 + i) > 0.2 ? 0.25 : 1), 0.8); o.updateMatrix(); this.oiseaux.setMatrixAt(i, o.matrix); } this.oiseaux.instanceMatrix.needsUpdate = true; }
    this.helico.visible = avecHelico; if (avecHelico) { const a = p.th + 0.5 * Math.sin(t * 0.07), d = 125; this.helico.position.set(Math.cos(a) * d - Math.sin(p.th) * 34, 30 + 3 * Math.sin(t * 0.4), Math.sin(a) * d + Math.cos(p.th) * 34); this.helico.rotation.set(0.06 * Math.sin(t * 0.6), -p.th + 0.25 * Math.sin(t * 0.2), -0.1 - 0.05 * Math.sin(t * 0.5)); this.rotor.rotation.y += dt * 38; }
  }
  oter(o) { if (!o) return; this.g.remove(o); o.traverse((m) => { this.tournants.delete(m); if (m.geometry && !this.garde.has(m.geometry)) m.geometry.dispose(); if (m.isInstancedMesh) m.dispose(); for (const x of [m.material ?? []].flat()) if (!this.partages.has(x)) { x.map?.dispose(); x.dispose(); } }); }
}
