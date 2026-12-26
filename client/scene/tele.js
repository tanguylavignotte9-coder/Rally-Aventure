// Retransmission : interpolation des positions, caméras et réalisation automatique.
import * as T from 'three';
import { Monde } from './monde.js';
import { Voiture3D } from './voitures.js';
import { Image3D } from './image.js';
import { allumer } from './eclairage.js';
import { Poussiere, FUMEE, Pluie, Traces } from './effets.js';
import { STEP, reliefDanger, dangerEn } from '/shared/route.js';
import { noise1, clamp, lerp } from '/shared/rng.js';
import { COURSE } from '/shared/regles.js';
import { meteo } from '/shared/weather.js';

const PLANS = ['bord', 'heli', 'suivi', 'large', 'roue', 'bord', 'drone', 'avant', 'bord', 'capot', 'large', 'heli'];
/** Niveaux de détail : mobile (léger), normal, beau. Automatique : léger sur téléphone et tablette, normal ailleurs. */
export const qualite = (n) => ({ mobile: n === 'leger' || (n !== 'beau' && (matchMedia('(pointer:coarse)').matches || innerWidth < 760)), beau: n === 'beau' });
export class Tele {
  constructor(canvas, app, surImage) {
    this.app = app; this.canvas = canvas; this.surImage = surImage; this.q = qualite(app.qualite); this.q.ombres = true;
    this.r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap; this.r.info.autoReset = false; this.preparerImage();
    this.q.env = this.reflets();
    this.cam = new T.PerspectiveCamera(45, 1, 0.25, 26000); this.mode = 'auto'; this.cible = null; this.sujet = null; this.snaps = []; this.fps = 60; this.orbite = { a: 2.4, h: 0.3, d: 9 }; this.lookL = new T.Vector3(); this.position = new T.Vector3();
    app.on('instantane', (b) => this.recevoir(b)); this.nouvelle(); this.gestes(); this.boucle = this.boucle.bind(this);
  }
  preparerImage() { this.image?.liberer(); this.image = new Image3D(this.r, { halo: this.q.mobile ? 0 : this.q.beau ? 6 : 5, lissage: this.q.mobile ? 2 : 4 }); this.max = this.q.beau ? 2 : this.q.mobile ? 1.6 : 1.75; this.ech = Math.min(devicePixelRatio || 1, this.max); this.w = 0; }
  /** Change le niveau de détail : la scène est reconstruite. */
  regler(niveau) { const { env, ombres } = this.q, { snaps, off, sujet } = this; this.q = { ...qualite(niveau), env, ombres }; this.preparerImage(); this.nouvelle(); Object.assign(this, { snaps, off, sujet }); }
  /** Environnement réfléchi par la peinture, les vitres et l'eau : le ciel du moment, l'astre à sa place, le sol. Toujours la même texture, redessinée. */
  reflets(haut = '#4d86bd', bas = '#a9cbe0', sol = '#6d5a45', astre = null, eclat = 1) {
    const c = (this.cR ??= Object.assign(document.createElement('canvas'), { width: 128, height: 64 })), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 64); for (const [k, v] of [[0, haut], [0.3, haut], [0.49, bas], [0.51, sol], [1, sol]]) g.addColorStop(k, v); x.fillStyle = g; x.fillRect(0, 0, 128, 64);
    const u = astre ? ((Math.atan2(astre.z, astre.x) / (2 * Math.PI) + 0.5) % 1) * 128 : 40, v = astre ? (0.5 - Math.asin(clamp(astre.y, 0, 1)) / Math.PI) * 64 : 14; for (const d of [-128, 0, 128]) { const s = x.createRadialGradient(u + d, v, 0, u + d, v, 11); s.addColorStop(0, `rgba(255,252,240,${eclat})`); s.addColorStop(1, 'rgba(255,240,215,0)'); x.fillStyle = s; x.fillRect(0, 0, 128, 32); }
    const t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.SRGBColorSpace; this.pmrem ??= new T.PMREMGenerator(this.r); this.rR = this.pmrem.fromEquirectangular(t, this.rR ?? null); t.dispose(); return this.rR.texture;
  }
  /** Redessine les reflets quand la lumière a assez changé. */
  suivreReflets(M, met, now) {
    const h = M.uC.haut.value, b = M.uC.bas.value, k = [h.r, h.g, h.b, b.r, b.g, b.b, M.dirSoleil.x * 0.5, M.dirSoleil.y * 0.5], a = this.kR; if (a && (now - this.tRef < 1500 || M.eclair > 0 || k.reduce((n, x, i) => n + Math.abs(x - a[i]), 0) < 0.07)) return; this.kR = k; this.tRef = now;
    const sol = M.hemi.groundColor.clone().multiplyScalar(lerp(0.25, 0.62, 1 - met.nuit)); this.reflets(`#${h.getHexString()}`, `#${b.getHexString()}`, `#${sol.getHexString()}`, M.dirSoleil, clamp(M.soleil.intensity / 3.4, 0, 1));
  }
  nouvelle() {
    this.monde?.detruire(); this.scene = new T.Scene(); this.monde = new Monde(this.app.route, this.scene, this.q); this.dust = new Poussiere(this.scene, this.q.mobile ? 700 : 1800); this.traces = new Traces(this.scene, this.q.mobile ? 1200 : 5000); this.pluie = new Pluie(this.scene, this.q.mobile ? 1400 : this.q.beau ? 7000 : 4200); this.voitures = new Map(); this.snaps = []; this.tR = null; this.off = undefined; this.sujet = null; this.plan = null; this.survol = 3000; this.coupe = true;
  }
  demarrer() { if (this.marche) return; this.marche = true; this.avant = performance.now(); this.coupe = true; requestAnimationFrame(this.boucle); }
  arreter() { this.marche = false; this.app.son?.taire(); this.app.copilote?.taire(); }
  survolSuivant() { this.survol = Math.random() * (this.app.route.total - 5000) + 1000; this.coupe = true; }
  interet(id) { this.vedette = { id, t: performance.now() }; }
  gestes() {
    const P = new Map(), c = this.canvas; c.addEventListener('pointerdown', (e) => { P.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); }); const fin = (e) => P.delete(e.pointerId); c.addEventListener('pointerup', fin); c.addEventListener('pointercancel', fin);
    c.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (P.size === 2) { const o = [...P].find(([k]) => k !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(e.clientX - o[0], e.clientY - o[1]); this.orbite.d = clamp((this.orbite.d * a) / Math.max(b, 1), 4, 160); } else { this.orbite.a += dx * 0.007; this.orbite.h = clamp(this.orbite.h + dy * 0.005, 0.03, 1.45); } P.set(e.pointerId, [e.clientX, e.clientY]); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.orbite.d = clamp(this.orbite.d * Math.exp(e.deltaY * 0.0011), 4, 160); }, { passive: false });
  }

  // ---- Positions reçues du serveur ----
  recevoir(b) {
    const v = new DataView(b); if (v.getUint8(0) !== 1) return; const S = { T: v.getFloat64(1, true), re: performance.now() / 1000, c: new Map() }, n = v.getUint8(9);
    for (let i = 0, o = 10; i < n; i++, o += COURSE.octets) S.c.set(v.getUint8(o), { etat: v.getUint8(o + 1), fl: v.getUint8(o + 2), s: v.getUint32(o + 3, true) / 1000, x: v.getInt32(o + 7, true) / 1000, z: v.getInt32(o + 11, true) / 1000, d: v.getInt16(o + 15, true) / 1000, psi: v.getInt16(o + 17, true) / 10000, v: v.getInt16(o + 19, true) / 100, volant: v.getInt16(o + 21, true) / 10000, comp: v.getInt16(o + 23, true) / 1000, ax: v.getInt16(o + 25, true) / 500, ay: v.getInt16(o + 27, true) / 500, gaz: v.getUint8(o + 29) / 255, frein: v.getUint8(o + 30) / 255, glisse: v.getUint8(o + 31) / 200, pou: v.getUint8(o + 32) / 255, cause: v.getUint8(o + 33), rap: v.getUint8(o + 34), reg: v.getUint8(o + 35) / 255 });
    const d = this.snaps.at(-1); if (d && S.T <= d.T) return; this.snaps.push(S); if (this.snaps.length > 40) this.snaps.shift();
    // Horloge : décalage moyen entre le temps de la course et celui du navigateur, et irrégularité des arrivées
    const vit = this.app.meta?.vitesse || 1, off = S.T / vit - S.re; if (this.vitH !== vit || this.off === undefined || Math.abs(off - this.off) > 0.8) { this.vitH = vit; this.off = off; this.retardR = 0.03; }
    const e = off - this.off; this.off += e * (vit > 1 ? 0.15 : 0.02); this.retardR = Math.max(this.retardR * 0.998, -e);
  }
  /** Temps de course à afficher : juste assez en retard pour avoir toujours deux instantanés autour. */
  horloge(now, dt, vit) {
    const cible = (now / 1000 + this.off - clamp(0.06 + 1.3 * this.retardR, 0.08, 0.5)) * vit;
    if (this.tR === null || Math.abs(cible - this.tR) > 1.2 * vit) return (this.tR = cible);
    return (this.tR = Math.max(this.tR, this.tR + dt * vit + (cible - this.tR - dt * vit) * Math.min(1, dt * 2)));
  }
  /** État d'une voiture au temps t : courbe passant par les instantanés avec leur vitesse, sans cassure entre deux. */
  etatA(id, t) {
    const S = this.snaps; if (!S.length) return null; let i = S.length - 1; while (i > 0 && S[i - 1].T > t) i--; const B = S[i], A = S[Math.max(0, i - 1)], b = B.c.get(id), a = A.c.get(id); if (!a || !b) return null;
    const h = B.T - A.T || 1, u = A === B ? 1 : clamp((t - A.T) / h, 0, 1 + 0.12 / h), o = { etat: b.etat, fl: b.fl, cause: b.cause, rap: b.rap }, L = ['reg', 'v', 'ax', 'ay', 'gaz', 'frein', 'glisse', 'pou', 'd', 's', 'comp'];
    for (const k of L) o[k] = a[k] + (b[k] - a[k]) * u;
    const P = S[i - 2], N = S[i + 1], p = P?.c.get(id), n = N?.c.get(id), saut = Math.hypot(b.x - a.x, b.z - a.z) > Math.max(a.v, b.v, 3) * h * 1.6 + 1, tour = (x) => x - Math.round(x / (2 * Math.PI)) * 2 * Math.PI;
    if (saut || h > 0.35 || u > 1) { o.psi = a.psi + tour(b.psi - a.psi) * u; o.volant = a.volant + (b.volant - a.volant) * u; if (h > 0.35) return this.poser(o); o.x = a.x + (b.x - a.x) * u; o.z = a.z + (b.z - a.z) * u; o.cap = a.v > 3 ? Math.atan2(b.z - a.z, b.x - a.x) : o.psi; return this.poser(o); }
    const u2 = u * u, u3 = u2 * u, pente = (k, dif) => { const m = dif(a[k], b[k]) / h, m0 = p ? (dif(p[k], b[k]) / (B.T - P.T)) : m, m1 = n ? dif(a[k], n[k]) / (N.T - A.T) : m; return [m0, m1]; };
    const her = (k, dif) => { const [m0, m1] = pente(k, dif), D = dif(a[k], b[k]); o['d' + k] = ((6 * u - 6 * u2) * D) / h + (3 * u2 - 4 * u + 1) * m0 + (3 * u2 - 2 * u) * m1; return a[k] + (3 * u2 - 2 * u3) * D + h * ((u3 - 2 * u2 + u) * m0 + (u3 - u2) * m1); }, dir = (x, y) => y - x;
    o.x = her('x', dir); o.z = her('z', dir); o.volant = her('volant', dir); o.psi = her('psi', (x, y) => tour(y - x)); o.cap = o.v > 3 ? Math.atan2(o.dz, o.dx) : o.psi; return this.poser(o);
  }
  poser(o) {
    const R = this.app.route, i = clamp(Math.floor(o.s / STEP), 0, R.N - 2), u = o.s / STEP - i, th = R.TH[i] + (R.TH[i + 1] - R.TH[i]) * u; o.i = i; if (o.x === undefined) { o.x = R.X[i] + (R.X[i + 1] - R.X[i]) * u - Math.sin(th) * o.d; o.z = R.Z[i] + (R.Z[i + 1] - R.Z[i]) * u + Math.cos(th) * o.d; } o.y = R.Y[i] + (R.Y[i + 1] - R.Y[i]) * u; o.th = th; o.psi ??= th; o.cap ??= o.psi; o.ec = o.psi - th; o.ec -= Math.round(o.ec / (2 * Math.PI)) * 2 * Math.PI;
    const bord = Math.abs(o.d) - R.HW[i]; if (bord > 0 && !this.monde.aire(i)) o.y += 0.1 * Math.min(1, bord); o.pente = R.GR[i] + (R.GR[i + 1] - R.GR[i]) * u;
    // Chaque roue suit le relief du danger qu'elle traverse ; la caisse suit la moyenne
    const r = [[1.3, -0.8], [1.3, 0.8], [-1.3, -0.8], [-1.3, 0.8]].map(([a, c]) => { const s = o.s + a, g = dangerEn(R, clamp(Math.floor(s / STEP), 0, R.N - 1)); return g ? reliefDanger(g, s - g.s, o.d + c) : 0; }), m = (r[0] + r[1] + r[2] + r[3]) / 4; o.y += m; o.sols = r.map((h) => h - m); return o;
  }

  // ---- Réalisation ----
  choisir(L, now) {
    if (this.cible !== null && L.has(this.cible)) return this.cible; const actifs = [...L].filter(([, p]) => p.etat === 1), T_ = this.app.live; if (!actifs.length) return this.app.meta.monId ?? [...L].find(([, p]) => p.etat !== 3)?.[0] ?? [...L.keys()][0];
    if (this.vedette && now - this.vedette.t < 9000 && L.get(this.vedette.id)?.etat === 1) return this.vedette.id;
    if (this.sujet !== null && this.finSujet > now && L.get(this.sujet)?.etat === 1) return this.sujet; this.finSujet = now + 26000 + Math.random() * 16000;
    const pts = actifs.map(([id, p]) => { let n = Math.random() * 2.2; for (const [k, q] of actifs) if (k !== id) { const d = Math.abs(q.s - p.s); if (d < 180) n += 4 * (1 - d / 180); } const r = T_ ? T_.cl.findIndex((x) => x.id === id) : 5; n += r < 3 ? 1.4 - r * 0.3 : 0; if (id === this.app.meta.monId) n += 1.6; if (id === this.sujet) n -= 2; return [n, id]; }).sort((a, b) => b[0] - a[0]); return pts[0][1];
  }
  /** Emplacement d'une caméra fixe : au ras de la piste, ou en retrait et en hauteur pour montrer le paysage (large). */
  placerBord(p, large) {
    const R = this.app.route, M = this.monde; let best = null; for (let k = 0; k < 10; k++) { const av = clamp(p.v * (2.6 + (k % 5) * 0.5), 26, 150), j = clamp(p.i + Math.round(av / STEP), 0, R.N - 1), c = k % 2 ? 1 : -1, d = c * (R.HW[j] + (large ? 38 + Math.random() * 55 : 4.2 + Math.random() * 6) + M.aire(j)), x = R.X[j] - Math.sin(R.TH[j]) * d, z = R.Z[j] + Math.cos(R.TH[j]) * d, sol = M.hauteur(x, z), y = large ? Math.max(sol, R.Y[j]) + 5 + Math.random() * 9 : Math.max(sol + 1.3 + Math.random() * 2.6, R.Y[j] + 1.1); let vis = M.occupe(x, z) ? -0.6 : 0; for (let q = p.i; q <= j + 6; q += 3) { const i = clamp(q, 0, R.N - 1); let ok = 1; for (const u of [0.3, 0.6, 0.85]) if (M.hauteur(lerp(x, R.X[i], u), lerp(z, R.Z[i], u)) > lerp(y, R.Y[i] + 1.2, u)) { ok = 0; break; } vis += ok; } vis /= (j + 6 - p.i) / 3 + 1; vis += Math.min(0.3, Math.abs(R.K[j]) * 8); if (!best || vis > best.vis) best = { vis, x, y, z, j }; } return best;
  }
  camera(p, dt, now) {
    let m = this.mode; const auto = m === 'auto'; if (auto) { if (!this.plan || this.finPlan < now || this.planSujet !== this.sujet) { this.k = ((this.k ?? -1) + 1) % PLANS.length; this.plan = p.etat === 2 ? 'drone' : PLANS[this.k]; this.planSujet = this.sujet; this.finPlan = now + 8500 + Math.random() * 6500; this.coupe = true; } m = this.plan; }
    if (this.dernierMode !== m) { this.coupe = true; this.dernierMode = m; }
    const c = this.cam, M = this.monde, fx = Math.cos(p.psi), fz = Math.sin(p.psi), W = new T.Vector3(), L = new T.Vector3(p.x, p.y + 0.9, p.z), rap = this.app.meta.vitesse > 3; let fov = 45, doux = 6;
    if ((m === 'bord' || m === 'large') && !rap) { const large = m === 'large'; let b = this.pt; const loin = b && (p.s - b.j * STEP > 55 || Math.hypot(b.x - p.x, b.z - p.z) > (large ? 330 : 260)); if (this.coupe || !b || loin) { b = this.pt = this.placerBord(p, large); this.coupe = true; } W.set(b.x, b.y, b.z); const d = W.distanceTo(L); fov = large ? clamp((2 * Math.atan(17 / d) * 180) / Math.PI, 16, 44) : clamp((2 * Math.atan(5.2 / d) * 180) / Math.PI * 1.35, 9, 58); if (large) L.y += d * 0.035; doux = 40; L.y += 0.1; }
    else if (m === 'heli') { const a = now * 0.00004 + 1, d = 46; W.set(p.x - fx * d * Math.cos(a) * 0.9 - fz * d * Math.sin(a), p.y + 24, p.z - fz * d * Math.cos(a) * 0.9 + fx * d * Math.sin(a)); W.y = Math.max(W.y, M.hauteur(W.x, W.z) + 11); L.x += fx * 5; L.z += fz * 5; fov = 32; doux = 2.6; }
    else if (m === 'drone') { const a = now * 0.0002, d = p.etat === 2 ? 11 : 17; W.set(p.x + Math.cos(a + p.th) * d, p.y + 4.6, p.z + Math.sin(a + p.th) * d); W.y = Math.max(W.y, M.hauteur(W.x, W.z) + 1.4); fov = 46; doux = 4; }
    // Au ras de la roue avant, vers l'avant ; puis devant la voiture, tournée vers elle et ses poursuivants
    else if (m === 'roue') { W.set(p.x - fx * 2.9 - fz * 1.75, p.y + 0.95, p.z - fz * 2.9 + fx * 1.75); W.y = Math.max(W.y, M.hauteur(W.x, W.z) + 0.4); L.set(p.x + fx * 9 - fz * 0.5, p.y + 0.75 + p.pente * 9, p.z + fz * 9 + fx * 0.5); fov = 60; doux = 30; }
    else if (m === 'avant') { W.set(p.x + fx * 6.4 + fz * 1.7, p.y + 1.25 + p.pente * 6, p.z + fz * 6.4 - fx * 1.7); W.y = Math.max(W.y, M.hauteur(W.x, W.z) + 0.5); L.set(p.x - fx * 2, p.y + 0.95, p.z - fz * 2); fov = 52; doux = 30; }
    else if (m === 'capot') { W.set(p.x + fx * 0.32, p.y + 1.94 + p.assiette, p.z + fz * 0.32); L.set(p.x + fx * 22, p.y + 1.1 + (p.pente + p.tangage * 0.5) * 22, p.z + fz * 22); fov = 66; doux = 60; }
    else if (m === 'libre') { const { a, h, d } = this.orbite; W.set(p.x + Math.cos(a) * Math.cos(h) * d, p.y + 0.8 + Math.sin(h) * d, p.z + Math.sin(a) * Math.cos(h) * d); W.y = Math.max(W.y, M.hauteur(W.x, W.z) + 0.5); doux = 60; fov = 50; }
    else { // Poursuite : derrière la direction de marche, avec un temps de retard. On voit le nez entrer dans le virage et l'arrière glisser.
      const d = 8.6; if (this.coupe || this.az === undefined) this.az = p.cap; let e = p.cap - this.az; e -= Math.round(e / (2 * Math.PI)) * 2 * Math.PI; this.az += e * (1 - Math.exp(-4.5 * dt));
      const cx = Math.cos(this.az), cz = Math.sin(this.az); W.set(p.x - cx * d, p.y + 2.9 - p.pente * d * 0.7, p.z - cz * d); W.y = Math.max(W.y, M.hauteur(W.x, W.z) + 1.2); L.x += cx * 5; L.z += cz * 5; L.y += 0.4; fov = 54 + p.v * 0.24; doux = 25; }
    // Les positions de caméra sont suivies relativement à la voiture : aucun retard à grande vitesse
    const rel = W.sub(new T.Vector3(p.x, p.y, p.z)), rl = L.sub(new T.Vector3(p.x, p.y, p.z)), k = this.coupe ? 1 : 1 - Math.exp(-doux * dt); this.position.lerp(rel, k); this.lookL.lerp(rl, k); c.position.copy(this.position); const tr = m === 'capot' ? p.v * 0.0005 : m === 'heli' ? 0.05 : 0; if (tr) c.position.y += Math.sin(now * 0.021) * tr + Math.sin(now * 0.0017) * tr; c.up.set(0, 1, 0); c.lookAt(this.lookL); c.fov = this.coupe ? fov : lerp(c.fov, fov, 1 - Math.exp(-5 * dt)); this.coupeVue = this.coupe; this.coupe = false;
  }

  /** Donne au mixeur ce que la caméra a autour d'elle. Aucune information de plus que l'image. */
  sonoriser(p, L, O, met, dt, vit, coupe, now) {
    const son = this.app.son, R = this.app.route, M = this.monde, C = this.cam.position, vers = (x, y, z) => ({ x: x - O.x - C.x, y: y - O.y - C.y, z: z - O.z - C.z }), reel = vit <= 3;
    if (this.app.copilote && L) { if (reel) this.app.copilote.suivre(R, this.sujet, p, this.app.reglagesSon.volume); else this.app.copilote.taire(); } if (!son) return; son.parle = !!this.app.copilote?.parle;
    if (coupe || now - (this.tLieux || 0) > 400) { this.tLieux = now; this.pres = M.lieux.filter((l) => Math.abs(l.i - p.i) < 45).map((l) => ({ type: l.k === 'site' ? l.type : l.k, cle: l.s, x: l.x ?? R.X[l.i], z: l.z ?? R.Z[l.i], y: R.Y[l.i] + 1.5 })); }
    const tC = this.app.meta.cars, t = this.tR ?? 0, voitures = []; if (L) for (const [id, q] of L) if (Math.abs(q.s - p.s) < 600) voitures.push({ id, modele: tC[id].modele, q, o: vers(q.x, q.y + 0.8, q.z), surf: R.SF[q.i], rugo: clamp(R.RB[q.i], 0, 1), gue: M.gue(q.s), allume: q.etat === 0 && tC[id].tDepart - t < 60 });
    this.cam.updateMatrixWorld(); const e = this.cam.matrixWorld.elements, H = M.helico; son.scene({ voitures, sujet: this.sujet, suivi: L ? p : null, droite: { x: e[0], y: e[1], z: e[2] }, camera: this.dernierMode, coupe, dt, vite: !reel, met, biome: R.BI[p.i], lieux: this.pres.map((l) => ({ ...l, o: vers(l.x, l.y, l.z), d: Math.hypot(l.x - p.x, l.z - p.z) })), helico: H.visible ? { x: H.position.x - C.x, y: H.position.y - C.y, z: H.position.z - C.z } : null });
  }

  boucle(now) {
    if (!this.marche) return; requestAnimationFrame(this.boucle); const dt = clamp((now - this.avant) / 1000, 0.001, 0.1); this.avant = now; this.dtm = (this.dtm ?? 1 / 60) + (dt - (this.dtm ?? 1 / 60)) * 0.04; this.fps = 1 / this.dtm;
    // Adaptation automatique de la finesse à la puissance de l'appareil
    if (now - (this.tQ || 0) > 3500) { if (this.tQ) { const max = Math.min(devicePixelRatio || 1, this.max); if (this.fps < 34 && this.ech > 0.6) this.ech = Math.max(0.6, this.ech * 0.86); else if (this.fps > 57 && this.ech < max) this.ech = Math.min(max, this.ech * 1.08); } this.tQ = now; }
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; if (this.w !== w || this.h !== h || this.e !== this.ech) { this.w = w; this.h = h; this.e = this.ech; this.r.setPixelRatio(this.ech); this.r.setSize(w, h, false); const T_ = this.r.getDrawingBufferSize(new T.Vector2()); this.image.taille(T_.x, T_.y); this.cam.aspect = w / h; }
    const app = this.app, course = app.meta.phase !== 'inscription' && this.snaps.length; let p, L = null, vit = app.meta.vitesse || 1;
    if (course) {
      const S = this.snaps.at(-1); this.horloge(now, dt, vit);
      if (app.meta.phase === 'fin') this.tR = S.T; L = new Map(); for (const id of S.c.keys()) { const q = this.etatA(id, this.tR); if (q) L.set(id, q); }
      const s = this.choisir(L, now); if (s !== this.sujet) { this.sujet = s; this.coupe = true; } p = L.get(this.sujet);
    }
    if (!p) { this.survol = (this.survol + dt * 24) % (app.route.total - 500); this.sujet = null; p = this.poser({ s: this.survol, d: 0, v: 24, volant: 0, comp: 0.1, ax: 0, ay: 0, gaz: 0, frein: 0, glisse: 0, pou: 0, etat: 1, fl: 0, rap: 0, reg: 0 }); }
    const O = { x: p.x, y: p.y, z: p.z }, M = this.monde; const t = this.tR ?? 0, met = (this.m ??= {}); meteo(app.route, p.s, course ? app.meta.heureDepart + t / 3600 : 10, met); if (!course) { met.pluie = met.crue = 0; met.humide = 0; met.nuages *= 0.5; met.nuit = met.brume = met.sable = 0; }
    M.vie = { hum: met.humide, crue: met.crue, passees: course ? (s) => { let n = 0; for (const q of L.values()) if (q.s > s + 20 && q !== p) n++; return n; } : null }; M.maj(O.x, O.y, O.z, p.i, this.coupe); M.s0 = p.s; M.heure = course ? app.meta.heureDepart + t / 3600 : 10; M.lumiere(met, dt); this.suivreReflets(M, met, now);
    if (L) for (const [id, q] of L) {
      let v = this.voitures.get(id); const loin = Math.abs(q.s - p.s); if (loin > 1500) { if (v) v.g.visible = false; continue; } if (!v) { v = new Voiture3D(app.meta.cars[id], this.q); this.voitures.set(id, v); this.scene.add(v.g); } v.g.visible = true;
      q.assiette = clamp(0.103 - q.comp, -0.2, 0.32); const mou = 1 - Math.exp(-8 * dt); v.ro = (v.ro ?? 0) + (clamp(q.ay * 0.018, -0.13, 0.13) - (v.ro ?? 0)) * mou; v.ta = (v.ta ?? 0) + (clamp(q.ax * 0.013, -0.085, 0.07) - (v.ta ?? 0)) * mou; q.roulis = v.ro + 0.012 * noise1(q.s / 4, 3); q.tangage = v.ta + 0.012 * noise1(q.s / 5, 4) * Math.min(1, q.v / 8); q.accel = vit; const ro = app.route.RB[q.i], air = q.comp < 0 ? 0.6 * q.assiette : 0; q.debat = [0, 1, 2, 3].map((k) => air + q.sols[k] + clamp(ro, 0, 0.8) * 0.085 * noise1(q.s / 1.7 + k * 40 - (k > 1 ? 1.6 : 0), 8 + (k & 1)) * Math.min(1, q.v / 6) + q.roulis * (k & 1 ? 0.5 : -0.5) * 0.3);
      v.g.position.set(q.x - O.x, q.y - O.y + 0.02, q.z - O.z); v.g.rotation.set(0, 0, 0); v.g.rotateY(-q.psi); v.g.rotateZ(Math.atan(q.pente * Math.cos(q.ec))); v.maj(q, dt, met.nuit, this.cam.position); const lav = app.route.bivouacs.reduce((m, b) => (b.s < q.s ? b.s : m), 0); v.salir((q.s - lav) / 1000, app.route.SF[q.i], met.humide);
      if (loin < 250 && q.v > 3 && M.gue(q.s)) for (let k = 0; k < (this.q.mobile ? 2 : 6); k++) { const c = k & 1 ? 1 : -1, fx = Math.cos(q.psi), fz = Math.sin(q.psi); this.dust.emettre(q.x + fx * 1.2 - fz * c, q.y + 0.2, q.z + fz * 1.2 + fx * c, fx * q.v * 0.5 - fz * c * 4, 2.2 + Math.random() * 2.4, fz * q.v * 0.5 + fx * c * 4, 0.45, 0.8, 5, 0.3); }
      v.abimer(q.fl); const fum = (q.fl >> 3) & 3; // fumée du capot : vapeur, grise, puis noire
      if (fum && loin < 500) { v.fume = (v.fume || 0) + dt * (this.q.mobile ? 7 : 16) * (0.6 + 0.4 * fum); while (v.fume > 1) { v.fume--; const fx = Math.cos(q.psi), fz = Math.sin(q.psi), a = 1.2 - Math.random() * 0.4, b = (Math.random() - 0.5) * 0.7; this.dust.emettre(q.x + fx * a - fz * b, q.y + 1.15, q.z + fz * a + fx * b, fx * q.v * 0.92, 1.1 + Math.random() * 0.8, fz * q.v * 0.92, 0.3 + 0.13 * fum, 0.9 + 0.3 * fum, FUMEE + fum, 0.12 + 0.08 * fum); } } else v.fume = 0;
      if (id === this.sujet) Object.assign(p, q);
      const surf = app.route.SF[q.i]; if (loin < 400) this.traces.rouler(v, q, surf, met.humide, (s, d) => M.chaussee(s, d)[1], O);
      if (q.glisse > 0.12 && q.v > 6 && loin < 160 && surf !== 5 && !this.q.mobile) for (let k = 0; k < 3; k++) if (Math.random() < dt * 60 * Math.min(1, q.glisse * 2.5)) { const fx = Math.cos(q.psi), fz = Math.sin(q.psi), c = (Math.random() < 0.5 ? 1 : -1) * 0.8, l = -Math.sign(q.volant || 1) * q.v * 0.12; this.dust.emettre(q.x - fx * 1.5 - fz * c, q.y + 0.15, q.z - fz * 1.5 + fx * c, fx * q.v * 0.35 - fz * l, 1.5 + Math.random() * 2.5, fz * q.v * 0.35 + fx * l, 0.5 + Math.random() * 0.4, 1.1, surf, 0.5); } // gerbe de terre vers l’extérieur
      if (q.pou > 0.05 && loin < 700 && q.v > 4) { v.reste = (v.reste || 0) + dt * q.pou * (this.q.mobile ? 20 : 44) * (0.5 + q.v / 40) * (1 + q.glisse * 3); while (v.reste > 1) { v.reste--; const c = Math.random() < 0.5 ? 1 : -1, r = Math.random() * dt * q.v, fx = Math.cos(q.psi), fz = Math.sin(q.psi); this.dust.emettre(q.x - fx * (1.6 + r) - fz * c * 0.85, q.y + 0.25, q.z - fz * (1.6 + r) + fx * c * 0.85, fx * q.v * 0.22 - fz * c * 1.2, 0.7 + Math.random() * 1.5, fz * q.v * 0.22 + fx * c * 1.2, 0.9 + Math.random() * 0.9, 2 + Math.random() * 2.8, surf, 0.17 + 0.25 * q.pou); } }
      if (met.humide > 0.4 && q.v > 8 && loin < 200 && Math.random() < dt * 26) this.dust.emettre(q.x - Math.cos(q.psi) * 1.7, q.y + 0.3, q.z - Math.sin(q.psi) * 1.7, Math.cos(q.psi) * q.v * 0.4, 1.6, Math.sin(q.psi) * q.v * 0.4, 0.45, 0.7, 5, 0.22);
    }
    p.assiette ??= 0; p.tangage ??= 0; this.camera(p, dt, now); this.cam.updateProjectionMatrix();
    const j = 1 - met.nuit; this.dust.u.ech.value = (h * this.ech) / (2 * Math.tan((this.cam.fov * Math.PI) / 360)); this.dust.u.amb.value.copy(M.hemi.color).multiplyScalar(M.hemi.intensity * lerp(0.1, 0.2, j)); this.dust.u.sol.value.copy(M.dirSoleil); this.dust.maj(dt, O, met.vent * 1.8 * Math.cos(met.dir), met.vent * 1.8 * Math.sin(met.dir)); this.traces.maj(O); this.pluie.u.px.value = 1 / this.dust.u.ech.value; this.pluie.maj(dt, this.cam.position, O, met, M.hemi.color); const im = this.image.mFin.uniforms, nue = this.dernierMode === 'capot'; im.temps.value = (now / 1000) % 600; im.flou.value = this.q.mobile || !['suivi', 'capot', 'roue', 'avant'].includes(this.dernierMode) ? 0 : clamp((p.v - 12) / 30, 0, 1); im.nez.value = nue ? 1 : 0; im.gout.value = nue && !this.q.mobile ? clamp(met.pluie * 1.3, 0, 1) : 0;
    M.animer(dt, now, p, !!L && met.nuit < 0.6 && p.etat === 1 && this.plan !== 'heli' && this.mode !== 'heli' && !this.q.mobile);
    this.monde.dome.position.copy(this.cam.position); this.sonoriser(p, L, O, met, dt, vit, this.coupeVue, now);
    this.cam.updateMatrixWorld(); const allumees = []; if (L) for (const [id, q] of L) { const v = this.voitures.get(id); if (v?.g.visible && q.etat < 3) allumees.push(v.g); } allumer(allumees, this.cam, met.nuit, this.q.mobile ? 2 : 4); this.image.expo = lerp(1.16, 1.35, met.nuit) + 0.22 * clamp(1 - Math.abs(met.soleil - 0.1) / 0.3, 0, 1) * (1 - met.nuit);
    this.r.info.reset(); this.image.rendre(this.scene, this.cam); if (this.sujet !== null) this.surImage(p); this.pret = true;
  }
}
