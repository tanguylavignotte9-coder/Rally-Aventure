// Génération du parcours : tracé, relief, surfaces, roadbook. Tout découle de la graine.
// Le tracé avance toujours vers l'est (x croissant) : il ne se recoupe jamais.
import { rng, noise1, noise2, clamp, lerp, smooth } from './rng.js';

export const STEP = 5; // m entre deux points du tracé
export const LIGNE_DEPART = 200; // les voitures attendent en file derrière cette ligne
export const SURFACES = [
  { id: 'sable', nom: 'Sable', mu: 0.56, crr: 0.085, wet: { mu: 1.04, crr: 0.8 }, dust: 0.7, wear: 0.55, punct: 0.12, color: '#d9a65c' },
  { id: 'gravier', nom: 'Gravier', mu: 0.62, crr: 0.03, wet: { mu: 0.88, crr: 1.15 }, dust: 1, wear: 1, punct: 0.6, color: '#a98f6d' },
  { id: 'roche', nom: 'Roche', mu: 0.74, crr: 0.034, wet: { mu: 0.74, crr: 1 }, dust: 0.35, wear: 1.75, punct: 1.8, color: '#8b6f5e' },
  { id: 'terre', nom: 'Terre', mu: 0.68, crr: 0.028, wet: { mu: 0.58, crr: 2.6 }, dust: 0.9, wear: 0.85, punct: 0.35, color: '#a5603a' },
  { id: 'dur', nom: 'Terre dure', mu: 0.8, crr: 0.018, wet: { mu: 0.52, crr: 2.4 }, dust: 0.55, wear: 0.95, punct: 0.2, color: '#d8cbb0' },
  { id: 'goudron', nom: 'Goudron', mu: 0.95, crr: 0.013, wet: { mu: 0.74, crr: 1 }, dust: 0.04, wear: 1.25, punct: 0.08, color: '#5c5a58' },
];
const [SABLE, GRAVIER, ROCHE, TERRE, DUR, GOUDRON] = [0, 1, 2, 3, 4, 5];

// La course suit TOUJOURS une route ou un chemin tracé et bordé : aucun biome n'est une zone ouverte.
// Un biome fixe le type de chemin (surface, demi-largeur hw, virages) et le décor autour.
// rough : 0 lisse … 1 très cassant ; r : rayon des virages ; gap : lignes droites ; nav : bifurcations piégeuses
export const BIOMES = [
  { id: 'dunes', nom: 'Piste des dunes', surf: SABLE, alt: DUR, altP: 0.3, rough: 0.22, hw: 4.6, r: [35, 180], gap: [40, 280], ang: [0.4, 1.6], mont: 0, hill: 18, dune: 6.5, veg: 0.05, nav: 0.9 },
  { id: 'piste', nom: 'Piste du désert', surf: GRAVIER, alt: TERRE, altP: 0.3, rough: 0.27, hw: 4.8, r: [60, 420], gap: [120, 900], ang: [0.2, 1.1], mont: 10, hill: 25, dune: 0, veg: 0.5, nav: 0.5 },
  { id: 'rocaille', nom: 'Chemin de rocaille', surf: ROCHE, alt: GRAVIER, altP: 0.35, rough: 0.62, hw: 4.2, r: [25, 130], gap: [40, 280], ang: [0.4, 1.5], mont: 25, hill: 30, dune: 0, veg: 0.35, nav: 0.8 },
  { id: 'montagne', nom: 'Route de montagne', surf: GRAVIER, alt: GOUDRON, altP: 0.4, rough: 0.33, hw: 3.9, r: [14, 85], gap: [25, 230], ang: [0.6, 2.7], mont: 210, hill: 30, dune: 0, veg: 0.8, nav: 0.3 },
  { id: 'oued', nom: 'Chemin des gorges', surf: GRAVIER, alt: SABLE, altP: 0.35, rough: 0.48, hw: 4.3, r: [28, 140], gap: [30, 220], ang: [0.4, 1.5], mont: 70, hill: 14, dune: 0, veg: 1.1, nav: 0.7 },
  { id: 'chott', nom: 'Chaussée du lac salé', surf: DUR, alt: GRAVIER, altP: 0.2, rough: 0.13, hw: 5.2, r: [150, 700], gap: [300, 1600], ang: [0.15, 0.7], mont: 0, hill: 1.5, dune: 0, veg: 0, nav: 0.3 },
  { id: 'savane', nom: 'Piste de savane', surf: TERRE, alt: GRAVIER, altP: 0.2, rough: 0.33, hw: 4.6, r: [35, 260], gap: [70, 520], ang: [0.3, 1.4], mont: 0, hill: 20, dune: 0, veg: 2, nav: 0.7 },
  { id: 'foret', nom: 'Chemin forestier', surf: TERRE, alt: GRAVIER, altP: 0.45, rough: 0.36, hw: 3.9, r: [22, 150], gap: [35, 320], ang: [0.4, 1.7], mont: 45, hill: 28, dune: 0, veg: 5, nav: 0.9 },
  { id: 'plaine', nom: 'Route des plaines', surf: GOUDRON, alt: GRAVIER, altP: 0.35, rough: 0.1, hw: 4.2, r: [70, 450], gap: [150, 1000], ang: [0.25, 1.4], mont: 0, hill: 16, dune: 0, veg: 1.2, nav: 0.4 },
];

export const NB_SECTEURS = 24, SECTEURS_PAR_ETAPE = 3;
const LIEUX_A = ['Aïn', 'Oued', 'Bir', 'Ksar', 'Djebel', 'Erg', 'Tizi', 'Hassi', 'Dar', 'Tin'];
const LIEUX_B = ['Zerka', 'Tamlalt', 'Mellouk', 'Sahli', 'Ouzra', 'Khamsin', 'Adrar', 'Nefza', 'Taghit', 'Rhamra', 'Ifri', 'Assouf', 'Belma', 'Izri', 'Fadna', 'Guemra', 'Tarfa', 'Zagour'];

export function buildRoute(seed, longueurKm = 1650) {
  const R = rng(seed);
  const N = Math.round((longueurKm * 1000) / STEP) + 1;
  const total = (N - 1) * STEP;
  const route = { seed, N, total, longueurKm };

  // Noms de lieux
  const noms = new Set();
  while (noms.size < 40) noms.add(`${R.pick(LIEUX_A)} ${R.pick(LIEUX_B)}`);
  const noms_ = [...noms];

  // Zones calmes : départ, bivouacs, arrivée
  const secteurs = [], bivouacs = [];
  const secLen = total / NB_SECTEURS;
  for (let i = 0; i < NB_SECTEURS; i++) secteurs.push({ i, s0: i * secLen, s1: (i + 1) * secLen, nom: noms_[i + 1] });
  for (let k = SECTEURS_PAR_ETAPE; k < NB_SECTEURS; k += SECTEURS_PAR_ETAPE)
    bivouacs.push({ i: bivouacs.length, s: k * secLen, secteur: k, nom: noms_[k] });
  const calmes = [[0, 400], ...bivouacs.map((b) => [b.s - 350, b.s + 350]), [total - 500, total]];
  route.depart = noms_[0]; route.arrivee = noms_[NB_SECTEURS]; route.secteurs = secteurs; route.bivouacs = bivouacs;

  // Enchaînement des terrains
  const sections = [];
  let s = 0, prev = -1, sac = [];
  while (s < total) {
    if (!sac.length) sac = BIOMES.map((_, i) => i).concat([1, 3]).sort(() => R() - 0.5);
    let j = sac.findIndex((b) => b !== prev); if (j < 0) { sac = []; continue; }
    const b = s === 0 ? 1 : sac.splice(j, 1)[0];
    const len = R.range(16e3, 48e3);
    sections.push({ b, s0: s, s1: Math.min(total, s + len), x0: 0, nom: `${BIOMES[b].nom} (${R.pick(LIEUX_B)})` });
    s += len; prev = b;
  }
  route.sections = sections;

  // Virages : ligne droite, virage (rayon, angle), etc.
  const X = new Float64Array(N), Z = new Float64Array(N), TH = new Float32Array(N), K = new Float32Array(N);
  const virages = [];
  s = 60; let th = 0, sec = 0;
  while (s < total) {
    while (sec < sections.length - 1 && s > sections[sec].s1) sec++;
    const B = BIOMES[sections[sec].b];
    s += B.gap[0] + (B.gap[1] - B.gap[0]) * R() ** 1.8;
    const r = B.r[0] * (B.r[1] / B.r[0]) ** R();
    let ang = B.ang[0] + (B.ang[1] - B.ang[0]) * R() ** 1.6;
    const drift = 0.75 * noise1(s / 60e3, seed + 5);
    let sign = R() < 0.5 + clamp((th - drift) * 0.45, -0.5, 0.5) ? -1 : 1;
    if (Math.abs(th + sign * ang) > 1.42) sign = -sign;
    if (Math.abs(th + sign * ang) > 1.42) ang = 1.42 - Math.abs(th) * Math.sign(th) * sign;
    if (ang < 0.08) continue;
    const ramp = Math.min(22, (r * ang) * 0.45), len = r * ang + ramp;
    const calme = calmes.find(([a, b]) => s + len > a && s < b);
    if (calme) { s = calme[1]; continue; }
    const i0 = Math.ceil(s / STEP), i1 = Math.floor((s + len) / STEP);
    let sum = 0;
    for (let i = i0; i <= i1 && i < N; i++) {
      const u = i * STEP - s;
      sum += K[i] = clamp(Math.min(u, len - u) / ramp, 0, 1);
    }
    if (sum === 0) continue;
    const k = (sign * ang) / (sum * STEP);
    for (let i = i0; i <= i1 && i < N; i++) K[i] *= k;
    virages.push({ s, len, r: Math.min(r, 1 / Math.abs(k)), ang, dir: sign });
    th += sign * ang; s += len;
  }
  th = 0; let x = 0, z = 0, si = 0;
  for (let i = 0; i < N; i++) {
    X[i] = x; Z[i] = z; TH[i] = th;
    while (si < sections.length && sections[si].s0 <= i * STEP) sections[si++].x0 = x;
    const kNext = i + 1 < N ? K[i + 1] : 0, mid = th + ((K[i] + kNext) / 2) * STEP * 0.5;
    x += Math.cos(mid) * STEP; z += Math.sin(mid) * STEP;
    th += ((K[i] + kNext) / 2) * STEP;
  }
  Object.assign(route, { X, Z, TH, K, virages });

  // Attributs de piste
  const HW = new Float32Array(N), RO = new Float32Array(N), SF = new Uint8Array(N), BI = new Uint8Array(N), Y = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const m = melange(route, X[i]), sp = i * STEP;
    HW[i] = m.hw * (1 + 0.12 * noise1(sp / 180, seed + 11));
    const A = BIOMES[m.b];
    const alt = A.altP > 0 && noise1(sp / 420, seed + 12) * 0.5 + 0.5 < A.altP * 0.9 ;
    SF[i] = alt ? A.alt : A.surf; BI[i] = m.b;
    RO[i] = clamp(m.rough * (1 + 0.45 * noise1(sp / 320, seed + 13)) + (alt && A.alt === ROCHE ? 0.15 : 0), 0.05, 1);
    Y[i] = baseHeight(route, X[i], Z[i]);
  }
  for (const [a, b] of calmes) for (let i = Math.max(0, Math.ceil(a / STEP)); i < Math.min(N, b / STEP); i++) { RO[i] = Math.min(RO[i], 0.15); if (SF[i] !== DUR) SF[i] = GRAVIER; HW[i] = Math.max(HW[i], 5.5); }

  // Dangers ponctuels
  const dangers = [];
  const TYPES = { 0: ['Langue de sable', 'Bosse', 'Ornières'], 1: ['Ornières', 'Saignée', 'Gué'], 2: ['Marche rocheuse', 'Cailloux', 'Saignée'], 3: ['Éboulis', 'Saignée', 'Pont étroit'], 4: ['Gué', 'Marche', 'Galets'], 5: ['Nids-de-poule', 'Bord affaissé'], 6: ['Ornières', 'Gué', 'Saignée'], 7: ['Racines', 'Ornières', 'Gué'], 8: ['Nids-de-poule', 'Ralentisseur', 'Passage à gué'] };
  for (let d = 1500; d < total - 1500; d += R.range(700, 5200)) {
    if (calmes.some(([a, b]) => d > a - 60 && d < b + 60)) continue;
    const i = Math.round(d / STEP), niveau = R() < 0.18 ? 3 : R() < 0.5 ? 2 : 1, n = 2 + Math.floor(R() * 5);
    const type = R.pick(TYPES[BI[i]]);
    dangers.push({ s: i * STEP, len: n * STEP, niveau, type });
    for (let j = i; j < i + n; j++) RO[j] = Math.max(RO[j], 0.45 + 0.3 * niveau);
  }
  // Bifurcations où le copilote peut se tromper de chemin
  const nav = [];
  for (let d = 4000; d < total - 4000; d += R.range(6e3, 26e3)) {
    const b = BIOMES[BI[Math.round(d / STEP)]];
    if (R() < 0.4 + b.nav * 0.35) nav.push({ s: d, diff: clamp(b.nav * R.range(0.35, 0.75), 0.1, 1) });
  }

  // Profil en long : terrassé pour rester carrossable, presque plat aux bivouacs
  for (const [a, b] of calmes) {
    const i0 = Math.max(0, Math.round(a / STEP) - 30), i1 = Math.min(N - 1, Math.round(b / STEP) + 30), im = (i0 + i1) >> 1, ym = Y[im], n = (i1 - i0) / 2;
    for (let i = i0; i <= i1; i++) Y[i] = lerp(ym, Y[i], smooth(0.55, 1, Math.abs(i - im) / n));
  }
  const P = new Float64Array(N + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < N; i++) P[i + 1] = P[i] + Y[i];
    for (let i = 0; i < N; i++) {
      const w = BI[i] === 0 ? 3 : 9, a = Math.max(0, i - w), b = Math.min(N, i + w + 1);
      Y[i] = (P[b] - P[a]) / (b - a);
    }
  }
  for (let i = 1; i < N; i++) Y[i] = Math.min(Y[i], Y[i - 1] + maxG(BI[i]) * STEP);
  for (let i = N - 2; i >= 0; i--) Y[i] = Math.min(Y[i], Y[i + 1] + maxG(BI[i]) * STEP);
  for (let i = 1; i < N - 1; i++) Y[i] = (Y[i - 1] + Y[i] * 2 + Y[i + 1]) / 4;
  const GR = new Float32Array(N), KV = new Float32Array(N);
  for (let i = 1; i < N - 1; i++) { GR[i] = (Y[i + 1] - Y[i - 1]) / (2 * STEP); KV[i] = (Y[i + 1] - 2 * Y[i] + Y[i - 1]) / (STEP * STEP); }
  Object.assign(route, { HW, RO, SF, BI, Y, GR, KV, dangers, nav });
  resumeSecteurs(route);
  return route;
}

const maxG = (b) => (b === 3 ? 0.165 : 0.14);

/** Mélange progressif des paramètres de terrain à la position x. */
const MIX = {};
export function melange(route, x, out = MIX) {
  const S = route.sections;
  let i = route._mi ?? 0;
  if (i >= S.length || S[i].x0 > x) i = 0;
  while (i < S.length - 1 && S[i + 1].x0 <= x) i++;
  route._mi = i;
  const A = BIOMES[S[i].b], w = 900;
  let B = A, t = 0;
  if (i > 0 && x - S[i].x0 < w) { B = BIOMES[S[i - 1].b]; t = 0.5 - smooth(0, w, x - S[i].x0) * 0.5; }
  else if (i < S.length - 1 && S[i + 1].x0 - x < w) { B = BIOMES[S[i + 1].b]; t = 0.5 - smooth(0, w, S[i + 1].x0 - x) * 0.5; }
  out.b = S[i].b; out.b2 = B === A ? S[i].b : BIOMES.indexOf(B); out.t = t;
  for (const k of ['hw', 'rough', 'mont', 'hill', 'dune', 'veg']) out[k] = lerp(A[k], B[k], t);
  return out;
}

/** Relief naturel, hors terrassement de la piste. */
export function baseHeight(route, x, z) {
  const sd = route.seed, m = melange(route, x);
  let h = 140 * noise2(x / 9000, z / 9000, sd + 21) + m.hill * noise2(x / 520, z / 520, sd + 22);
  if (m.mont > 1) {
    const r = 1 - Math.abs(noise2(x / 2300, z / 2300, sd + 23));
    h += m.mont * (r * r * 1.5 + 0.28 * noise2(x / 610, z / 610, sd + 24));
  }
  if (m.dune > 0.1) {
    const wx = x + 60 * noise2(x / 300, z / 300, sd + 26);
    const r = 1 - Math.abs(noise2(wx / 150, z / 330, sd + 25));
    h += m.dune * (r * r * 1.7 + 0.35 * noise2(x / 60, z / 90, sd + 27));
  }
  return h;
}

export function surfaceEn(route, i) { return SURFACES[route.SF[i]]; }

/** Trajectoire idéale (courbure minimale dans la largeur disponible). Calcul différé. */
export function racingLine(route) {
  if (route.LINE) return route;
  const { X, Z, TH, HW, K, N } = route;
  const D = new Float32Array(N), nx = new Float64Array(N), nz = new Float64Array(N);
  for (let i = 0; i < N; i++) { nx[i] = -Math.sin(TH[i]); nz[i] = Math.cos(TH[i]); }
  for (const st of [12, 6, 3, 2, 1]) for (let it = 0; it < 9; it++) {
    const back = it & 1;
    for (let q = st; q < N - st; q++) {
      const i = back ? N - 1 - q : q, a = i - st, b = i + st;
      const mx = (X[a] - X[i] + nx[a] * D[a] + X[b] - X[i] + nx[b] * D[b]) / 2;
      const mz = (Z[a] - Z[i] + nz[a] * D[a] + Z[b] - Z[i] + nz[b] * D[b]) / 2;
      const lim = Math.max(0.3, HW[i] - 1.35), t = mx * nx[i] + mz * nz[i];
      D[i] = t > lim ? lim : t < -lim ? -lim : t;
    }
  }
  const T = Float32Array.from(D);
  for (let i = 2; i < N - 2; i++) D[i] = (T[i - 2] + 2 * T[i - 1] + 3 * T[i] + 2 * T[i + 1] + T[i + 2]) / 9;
  const KL = new Float32Array(N);
  for (let i = 1; i < N - 1; i++) KL[i] = K[i] / (1 - K[i] * D[i]) + (D[i + 1] - 2 * D[i] + D[i - 1]) / (STEP * STEP);
  route.LINE = D; route.KL = KL;
  return route;
}

function resumeSecteurs(route) {
  const { secteurs, SF, RO, K, Y, BI, dangers, nav, virages } = route;
  for (const q of secteurs) {
    const a = Math.round(q.s0 / STEP), b = Math.round(q.s1 / STEP), surf = SURFACES.map(() => 0), bio = BIOMES.map(() => 0);
    let ro = 0, up = 0, k = 0;
    for (let i = a; i < b; i++) { surf[SF[i]]++; bio[BI[i]]++; ro += RO[i]; k += Math.abs(K[i]); if (Y[i + 1] > Y[i]) up += Y[i + 1] - Y[i]; }
    const n = b - a;
    q.surf = surf.map((v) => v / n); q.biomes = bio.map((v) => v / n); q.rough = ro / n; q.deniv = Math.round(up);
    q.sinuo = (k * STEP) / (n * STEP / 1000); // radians par km
    q.dangers = dangers.filter((d) => d.s >= q.s0 && d.s < q.s1).length;
    q.dangers3 = dangers.filter((d) => d.s >= q.s0 && d.s < q.s1 && d.niveau === 3).length;
    q.nav = nav.filter((d) => d.s >= q.s0 && d.s < q.s1).reduce((t, d) => t + d.diff, 0);
    q.virages = virages.filter((v) => v.s >= q.s0 && v.s < q.s1 && v.r < 45).length;
    q.difficulte = clamp(Math.round(1 + q.rough * 2.6 + q.sinuo * 0.28 + q.surf[0] * 1.3 + q.nav * 0.12), 1, 5);
    q.terrain = q.biomes.map((p, i) => ({ p, i })).filter((e) => e.p > 0.08).sort((u, v) => v.p - u.p).map((e) => ({ id: BIOMES[e.i].id, nom: BIOMES[e.i].nom, p: e.p }));
  }
}

/** Notes du copilote pour un tronçon [s0, s1]. */
export function notesRoadbook(route, s0, s1, minNiveau = 0) {
  const out = [];
  for (const v of route.virages) if (v.s >= s0 && v.s < s1) {
    const n = v.r < 20 ? 3 : v.r < 40 ? 2 : v.r < 90 ? 1 : 0;
    if (n < minNiveau || (n === 0 && v.ang < 0.5)) continue;
    const force = v.ang > 2 && v.r < 32 ? 'Épingle' : v.r < 30 ? 'Virage serré' : v.r < 70 ? 'Virage moyen' : 'Courbe rapide';
    out.push({ s: v.s, type: 'virage', dir: v.dir, ang: v.ang, r: v.r, niveau: n, txt: `${force} à ${v.dir > 0 ? 'droite' : 'gauche'}` });
  }
  for (const d of route.dangers) if (d.s >= s0 && d.s < s1 && d.niveau >= minNiveau) out.push({ s: d.s, type: 'danger', niveau: d.niveau, txt: d.type });
  for (const d of route.nav) if (d.s >= s0 && d.s < s1) out.push({ s: d.s, type: 'nav', niveau: d.diff > 0.6 ? 2 : 1, txt: 'Bifurcation piégeuse' });
  for (const c of route.sections) if (c.s0 >= s0 && c.s0 < s1) out.push({ s: c.s0, type: 'terrain', niveau: 0, txt: `Entrée : ${c.nom}` });
  for (const b of route.bivouacs) if (b.s >= s0 && b.s < s1) out.push({ s: b.s, type: 'bivouac', niveau: 0, txt: `Bivouac ${b.nom}` });
  return out.sort((a, b) => a.s - b.s);
}
