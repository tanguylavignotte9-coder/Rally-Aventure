// Génération du parcours : tracé, relief, surfaces, roadbook. Tout découle de la graine.
// Le tracé avance toujours vers l'est (x croissant) : il ne se recoupe jamais.
import { sin, cos, exp, pow } from './exact.js'; // jamais Math.sin, Math.cos, Math.exp ni ** ici : ils varient d'un navigateur à l'autre
import { COURSE, TERRAIN } from './regles.js';
import { nommer } from './lieux.js';
import { rng, noise1, noise2, clamp, lerp, smooth } from './rng.js';

export const STEP = 5; // m entre deux points du tracé
export const LIGNE_DEPART = 200; // les voitures attendent en file derrière cette ligne
export const SURFACES = [
  { id: 'sable', nom: 'Sable', mu: 0.53, crr: 0.085, wet: { mu: 1.04, crr: 0.8 }, dust: 0.7, wear: 0.55, punct: 0.12, color: '#d9a65c' },
  { id: 'gravier', nom: 'Gravier', mu: 0.57, crr: 0.03, wet: { mu: 0.88, crr: 1.15 }, dust: 1, wear: 1, punct: 0.6, color: '#a98f6d' },
  { id: 'roche', nom: 'Roche', mu: 0.7, crr: 0.034, wet: { mu: 0.74, crr: 1 }, dust: 0.35, wear: 1.75, punct: 1.8, color: '#8b6f5e' },
  { id: 'terre', nom: 'Terre', mu: 0.62, crr: 0.028, wet: { mu: 0.64, crr: 2.6 }, dust: 0.9, wear: 0.85, punct: 0.35, color: '#a5603a' },
  { id: 'dur', nom: 'Terre dure', mu: 0.76, crr: 0.018, wet: { mu: 0.55, crr: 2.4 }, dust: 0.55, wear: 0.95, punct: 0.2, color: '#d8cbb0' },
  { id: 'goudron', nom: 'Goudron', mu: 0.95, crr: 0.013, wet: { mu: 0.74, crr: 1 }, dust: 0.04, wear: 1.25, punct: 0.08, color: '#5c5a58' },
];
const [SABLE, GRAVIER, ROCHE, TERRE, DUR, GOUDRON] = [0, 1, 2, 3, 4, 5];

// La course suit TOUJOURS une route ou un chemin tracé et bordé : aucun biome n'est une zone ouverte.
// Un biome fixe le type de chemin (surface, demi-largeur hw, virages) et le décor autour.
// temp : écart de température ; brume et sable : part du brouillard et du vent de sable que la région laisse se former
// rough : 0 lisse … 1 très cassant ; r : rayon des virages ; gap : lignes droites ; nav : bifurcations piégeuses
export const BIOMES = [
  { id: 'dunes', nom: 'Piste des dunes', surf: SABLE, alt: DUR, altP: 0.3, rough: 0.22, hw: 4.6, r: [35, 180], gap: [40, 280], ang: [0.4, 1.6], mont: 0, hill: 18, dune: 6.5, veg: 0.05, nav: 0.9, temp: 4, brume: 0, sable: 1 },
  { id: 'piste', nom: 'Piste du désert', surf: GRAVIER, alt: TERRE, altP: 0.3, rough: 0.27, hw: 4.8, r: [60, 420], gap: [120, 900], ang: [0.2, 1.1], mont: 10, hill: 25, dune: 0, veg: 0.5, nav: 0.5, temp: 3, brume: 0.1, sable: 0.9 },
  { id: 'rocaille', nom: 'Chemin de rocaille', surf: ROCHE, alt: GRAVIER, altP: 0.35, rough: 0.62, hw: 4.2, r: [25, 130], gap: [40, 280], ang: [0.4, 1.5], mont: 25, hill: 30, dune: 0, veg: 0.35, nav: 0.8, temp: 1, brume: 0.3, sable: 0.4 },
  { id: 'montagne', nom: 'Route de montagne', surf: GRAVIER, alt: GOUDRON, altP: 0.4, rough: 0.33, hw: 3.9, r: [14, 85], gap: [25, 230], ang: [0.6, 2.7], mont: 210, hill: 30, dune: 0, veg: 0.8, nav: 0.3, temp: -7, brume: 0.9, sable: 0 },
  { id: 'oued', nom: 'Chemin des gorges', surf: GRAVIER, alt: SABLE, altP: 0.35, rough: 0.48, hw: 4.3, r: [28, 140], gap: [30, 220], ang: [0.4, 1.5], mont: 70, hill: 14, dune: 0, veg: 1.1, nav: 0.7, temp: 0, brume: 0.8, sable: 0.2 },
  { id: 'chott', nom: 'Chaussée du lac salé', surf: DUR, alt: GRAVIER, altP: 0.2, rough: 0.13, hw: 5.2, r: [150, 700], gap: [300, 1600], ang: [0.15, 0.7], mont: 0, hill: 1.5, dune: 0, veg: 0, nav: 0.3, temp: 2, brume: 0.5, sable: 0.8 },
  { id: 'savane', nom: 'Piste de savane', surf: TERRE, alt: GRAVIER, altP: 0.2, rough: 0.33, hw: 4.6, r: [35, 260], gap: [70, 520], ang: [0.3, 1.4], mont: 0, hill: 20, dune: 0, veg: 2, nav: 0.7, temp: 2, brume: 0.5, sable: 0.25 },
  { id: 'foret', nom: 'Chemin forestier', surf: TERRE, alt: GRAVIER, altP: 0.45, rough: 0.36, hw: 3.9, r: [22, 150], gap: [35, 320], ang: [0.4, 1.7], mont: 45, hill: 28, dune: 0, veg: 5, nav: 0.9, temp: -3, brume: 1, sable: 0 },
  { id: 'plaine', nom: 'Route des plaines', surf: GOUDRON, alt: GRAVIER, altP: 0.35, rough: 0.1, hw: 4.2, r: [70, 450], gap: [150, 1000], ang: [0.25, 1.4], mont: 0, hill: 16, dune: 0, veg: 1.2, nav: 0.4, temp: -1, brume: 0.9, sable: 0 },
];

/**
 * Caractère d'une course, tiré avec la graine : une dominante, jamais un seul paysage. poids : fréquence de chaque région, dans l'ordre de BIOMES
 * (toutes présentes). Climat : pluie déplace le seuil des averses, temp en degrés, vent et brume renforcent ou calment, haut élève les plateaux.
 */
export const CARACTERES = [
  { id: 'desert', nom: 'Grand désert', dit: 'Du sable, de longues pistes et de la chaleur.', poids: [5, 4, 1, 1, 1, 2, 1, 1, 1], pluie: -0.16, temp: 5, vent: 0.12, brume: 0.4, haut: -0.1 },
  { id: 'montagne', nom: 'Haute route', dit: 'Des cols, des gorges, du froid et du brouillard.', poids: [1, 1, 2, 6, 3, 1, 1, 2, 1], pluie: 0.03, temp: -4, vent: -0.05, brume: 1.25, haut: 0.35 },
  { id: 'boue', nom: 'Terres de pluie', dit: 'De la terre partout, et un ciel menaçant.', poids: [1, 1, 1, 1, 1, 1, 5, 6, 1], pluie: 0.15, temp: -1, vent: -0.05, brume: 1.1, haut: -0.1 },
  { id: 'vitesse', nom: 'Lignes droites', dit: 'Des routes rapides, des plaines et des lacs salés.', poids: [1, 3, 1, 1, 1, 5, 1, 1, 6], pluie: 0, temp: 0, vent: 0.05, brume: 0.9, haut: 0 },
  { id: 'pierre', nom: 'Pays de pierre', dit: 'De la roche et des chemins qui cassent les voitures.', poids: [1, 2, 7, 2, 4, 1, 1, 1, 1], pluie: -0.05, temp: 2, vent: 0, brume: 0.7, haut: 0.15 },
  { id: 'traversee', nom: 'Grande traversée', dit: 'Un peu de tout, sans dominante.', poids: [2, 2, 2, 2, 2, 2, 2, 2, 2], pluie: 0, temp: 0, vent: 0, brume: 1, haut: 0.05 },
];

export const NB_SECTEURS = 24, SECTEURS_PAR_ETAPE = 3;

export function buildRoute(seed, longueurKm = COURSE.longueurKm) {
  const R = rng(seed), caractere = CARACTERES[Math.floor(rng(seed ^ 0x43415241)() * CARACTERES.length)]; // hasard à part
  const N = Math.round((longueurKm * 1000) / STEP) + 1;
  const total = (N - 1) * STEP;
  const route = { seed, N, total, longueurKm, caractere };

  // Zones calmes : départ, bivouacs, arrivée
  const secteurs = [], bivouacs = [];
  const secLen = total / NB_SECTEURS;
  for (let i = 0; i < NB_SECTEURS; i++) secteurs.push({ i, s0: i * secLen, s1: (i + 1) * secLen });
  for (let k = SECTEURS_PAR_ETAPE; k < NB_SECTEURS; k += SECTEURS_PAR_ETAPE)
    bivouacs.push({ i: bivouacs.length, s: k * secLen, secteur: k });
  const calmes = [[0, 400], ...bivouacs.map((b) => [b.s - 350, b.s + 350]), [total - 500, total]];
  route.secteurs = secteurs; route.bivouacs = bivouacs;

  // Enchaînement des terrains
  const sections = [];
  let s = 0, prev = -1, sac = [];
  while (s < total) {
    if (!sac.length) { sac = caractere.poids.flatMap((n, i) => Array(n).fill(i)); for (let i = sac.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [sac[i], sac[j]] = [sac[j], sac[i]]; } }
    let j = sac.findIndex((b) => b !== prev); if (j < 0) { sac = []; continue; }
    const b = s === 0 ? 1 : sac.splice(j, 1)[0];
    const len = R.range(16e3, 48e3);
    sections.push({ b, s0: s, s1: Math.min(total, s + len), x0: 0, nom: BIOMES[b].nom });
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
    s += B.gap[0] + (B.gap[1] - B.gap[0]) * pow(R(), 1.8);
    const r = B.r[0] * pow(B.r[1] / B.r[0], R());
    let ang = B.ang[0] + (B.ang[1] - B.ang[0]) * pow(R(), 1.6);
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
    x += cos(mid) * STEP; z += sin(mid) * STEP;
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

  // Dangers ponctuels. Certains barrent tout le chemin, d'autres n'en occupent qu'un côté : la trajectoire les contourne.
  const dangers = [], DG = new Uint16Array(N), RB = RO.slice();
  for (let d = 1500; d < total - 1500; d += R.range(700, 5200)) {
    if (calmes.some(([a, b]) => d > a - 60 && d < b + 60)) continue;
    const i = Math.round(d / STEP), niveau = R() < 0.18 ? 3 : R() < 0.5 ? 2 : 1, type = R.pick(DANGERS[BI[i]]), F = FORMES[type], n = Math.round(R.range(F.n[0], F.n[1]));
    const g = { s: i * STEP, len: n * STEP, niveau, type, forme: F.f, k: dangers.length };
    if (F.cote) {
      const c = R() < 0.5 ? -1 : 1, hw = Math.min(...HW.subarray(i, i + n + 1)), w = Math.min(hw * R.range(0.75, 1.1), 2 * hw - 3.3);
      g.c = c * (hw - w / 2); g.w = w; g.libre = c > 0 ? [-hw + 1.3, hw - w - 1.15] : [-hw + w + 1.15, hw - 1.3];
    } else if (F.f === 'pont') g.libre = [-0.7, 0.7];
    dangers.push(g);
    for (let j = i; j < i + n; j++) { DG[j] = dangers.length; if (!g.libre) RO[j] = Math.max(RO[j], durete(g)); }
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
  Object.assign(route, { HW, RO, RB, DG, SF, BI, Y, GR, KV, dangers, nav });
  resumeSecteurs(route);
  nommer(route, rng(seed ^ 0x4c494555)); // hasard à part : changer les noms ne change pas le tracé
  return route;
}

export const DANGERS = [['Langue de sable', 'Bosse', 'Ornières'], ['Ornières', 'Saignée', 'Gué'], ['Marche rocheuse', 'Cailloux', 'Saignée'], ['Éboulis', 'Saignée', 'Pont étroit'], ['Gué', 'Marche', 'Galets'], ['Nids-de-poule', 'Bord affaissé'], ['Ornières', 'Gué', 'Saignée'], ['Racines', 'Ornières', 'Gué'], ['Nids-de-poule', 'Ralentisseur', 'Passage à gué']];
export const FORMES = {
  'Langue de sable': { f: 'sable', n: [3, 6] }, Bosse: { f: 'bosse', n: [2, 2] }, Ralentisseur: { f: 'bosse', n: [1, 1] }, Saignée: { f: 'saignee', n: [1, 1] }, Marche: { f: 'marche', n: [2, 2] }, 'Marche rocheuse': { f: 'marche', n: [2, 3] },
  Racines: { f: 'racines', n: [2, 4] }, Gué: { f: 'gue', n: [2, 5] }, 'Passage à gué': { f: 'gue', n: [2, 4] }, 'Pont étroit': { f: 'pont', n: [3, 5] },
  Ornières: { f: 'ornieres', n: [5, 12], cote: 1 }, 'Nids-de-poule': { f: 'nids', n: [3, 8], cote: 1 }, 'Bord affaissé': { f: 'affaisse', n: [3, 7], cote: 1 }, Éboulis: { f: 'pierres', n: [3, 6], cote: 1 }, Cailloux: { f: 'pierres', n: [3, 7], cote: 1 }, Galets: { f: 'pierres', n: [3, 7], cote: 1 },
};
const durete = (g) => (g.forme === 'pont' ? 0 : g.forme === 'gue' ? 0.45 + 0.2 * g.niveau : 0.45 + 0.3 * g.niveau);
/** Danger présent au point i du tracé, ou null. */
export const dangerEn = (route, i) => (route.DG[i] ? route.dangers[route.DG[i] - 1] : null);
/** Altitude en mètres. Les plateaux montent sur des centaines de kilomètres : la pente est insensible, le tracé ne la contient pas. */
export const altitude = (route, s) => Math.max(0, 200 + route.Y[Math.min(route.N - 1, Math.round(s / STEP))] + TERRAIN.plateau * smooth(-0.3, 0.75, noise1(s / 330e3, route.seed + 81) + route.caractere.haut));
/** Dureté ajoutée par les ornières que les voitures précédentes ont creusées. c : { hum, passees }. */
export const creux = (si, c) => (c?.passees ? TERRAIN.ornieres[si] * Math.min(1, c.passees / TERRAIN.passages) * (TERRAIN.sec + (1 - TERRAIN.sec) * c.hum) : 0);
/** Dureté du chemin au point i, à l'écart d de l'axe : un danger d'un seul côté ne gêne que ceux qui roulent dedans. c, facultatif : état du terrain (crue, passages, humidité). */
export function rugosite(route, i, d, c = null) {
  const fond = route.RB[i] + creux(route.SF[i], c), g = dangerEn(route, i); if (!g) return fond;
  return g.libre && !(g.w && Math.abs(d - g.c) < g.w / 2 + 0.75) ? fond : Math.max(fond, durete(g) + (g.forme === 'gue' && c?.crue ? TERRAIN.gue * c.crue : 0));
}
/** Vitesse permise dans un gué haut traversé au pas (`c.pas`), sinon Infinity. */
export const vGue = (route, i, c) => (c.pas && c.crue >= TERRAIN.haute && dangerEn(route, i)?.forme === 'gue' ? TERRAIN.pas : Infinity);
/** Résistance de l'eau dans un gué, en part du poids. */
export const eauGue = (route, i, c) => { const g = dangerEn(route, i); return g?.forme === 'gue' ? TERRAIN.eau[0] + (TERRAIN.eau[1] - TERRAIN.eau[0]) * (c.crue || 0) : 0; };
/** Relief des dangers, en mètres au-dessus de la chaussée. Le même calcul sert aux suspensions et au dessin : ce qui secoue se voit. */
export function reliefDanger(g, u, d) {
  if (!g || u < 0 || u > g.len || g.forme === 'pont' || g.forme === 'gue') return 0;
  const A = 0.05 + 0.035 * g.niveau, b = Math.min(1, u / 1.2, (g.len - u) / 1.2), m = g.len / 2, G = (x, w) => exp((-x / w) * (x / w));
  if (g.w) { const e = (g.w / 2 - Math.abs(d - g.c)) / 0.5; if (e <= 0) return 0; const f = b * Math.min(1, e), n = 0.5 + 0.5 * noise2(u / 0.9, d / 0.9, g.k + 7);
    if (g.forme === 'ornieres') return f * A * (0.5 - 0.5 * cos((2 * Math.PI * (d - g.c)) / 1.75) + 0.35 * n);
    if (g.forme === 'nids') { const x = noise2((0.8 * u + 0.6 * d) / 1.7, (0.8 * d - 0.6 * u) / 1.5, g.k + 9); return f * A * (1.1 * smooth(-0.35, 0.05, x) * (1 - 0.6 * smooth(0.05, 0.6, x)) + 0.15 * n); }
    return f * A * (g.forme === 'affaisse' ? 0.3 + 0.8 * n * n : 0.9 * n * n); }
  if (g.forme === 'saignee') { const q = u - m - 0.12 * d; return 1.25 * A * b * (G(q - 1.05, 0.55) + G(q + 1.05, 0.55)); }
  if (g.forme === 'bosse') return 1.5 * A * b * G(u - m, g.type === 'Ralentisseur' ? 0.8 : 1.7);
  if (g.forme === 'marche') return 1.3 * A * smooth(m - 0.9, m - 0.35, u) * (1 - smooth(m, g.len, u));
  if (g.forme === 'racines') { const h = Math.max(0, sin(u * 1.7 + d * 0.55 + 1.2 * noise1(d / 2 + g.k, 5))); return A * b * h * h * h; }
  return 0.9 * A * b * (0.75 + 0.25 * noise2(u / 3, d / 2, g.k + 3)); // langue de sable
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

/**
 * Trajectoire idéale : la moins courbée possible dans la largeur du chemin, donc extérieur, corde, extérieur.
 * On minimise la somme des carrés de la courbure (K + D'' + K²D), D étant l'écart à l'axe, borné par les bords et par les
 * dangers contournables. Problème quadratique à bornes, résolu par ADMM : une seule factorisation, puis des balayages linéaires.
 */
export function racingLine(route) {
  if (route.LINE) return route;
  const { K, HW, SF, N, dangers } = route, h2 = STEP * STEP, lo = new Float64Array(N), hi = new Float64Array(N);
  for (let i = 0; i < N; i++) { hi[i] = Math.max(0.3, HW[i] - (SF[i] === GOUDRON ? 1.3 : 1.5)); lo[i] = -hi[i]; } // sur sol meuble, la voiture en glisse prend plus de place
  for (const g of dangers) if (g.libre) for (let i = Math.round(g.s / STEP) - 1, z = Math.round((g.s + g.len) / STEP) + 1; i <= z; i++) { lo[i] = Math.max(lo[i], g.libre[0]); hi[i] = Math.min(hi[i], g.libre[1]); if (lo[i] > hi[i]) lo[i] = hi[i] = (lo[i] + hi[i]) / 2; }
  // H = AᵀA + (eps + rho) I, à cinq diagonales ; A = différences secondes + K²
  const rho = 0.004, eps = 1.5e-5, c = new Float64Array(N), g = new Float64Array(N), d0 = new Float64Array(N), l1 = new Float64Array(N), l2 = new Float64Array(N);
  for (let i = 0; i < N; i++) c[i] = -2 + K[i] * K[i] * h2;
  for (let i = 1; i < N - 1; i++) { const k = K[i] * h2; g[i - 1] -= k; g[i] -= k * c[i]; g[i + 1] -= k; }
  for (let i = 0; i < N; i++) {
    const m = (k) => k > 0 && k < N - 1; // ligne k de A présente
    let a = eps + rho + (m(i) ? c[i] * c[i] : 0) + (m(i - 1) ? 1 : 0) + (m(i + 1) ? 1 : 0), b = i > 0 ? (m(i) ? c[i] : 0) + (m(i - 1) ? c[i - 1] : 0) : 0, e = i > 1 && m(i - 1) ? 1 : 0;
    const L2 = i > 1 ? e / d0[i - 2] : 0, L1 = i > 0 ? (b - (i > 1 ? L2 * d0[i - 2] * l1[i - 1] : 0)) / d0[i - 1] : 0;
    l2[i] = L2; l1[i] = L1; d0[i] = a - (i > 0 ? L1 * L1 * d0[i - 1] : 0) - (i > 1 ? L2 * L2 * d0[i - 2] : 0);
  }
  const x = new Float64Array(N), z = new Float64Array(N), u = new Float64Array(N);
  for (let it = 0; it < 90; it++) {
    for (let i = 0; i < N; i++) x[i] = g[i] + rho * (z[i] - u[i]) - (i > 0 ? l1[i] * x[i - 1] : 0) - (i > 1 ? l2[i] * x[i - 2] : 0);
    for (let i = 0; i < N; i++) x[i] /= d0[i];
    for (let i = N - 2; i >= 0; i--) x[i] -= l1[i + 1] * x[i + 1] + (i + 2 < N ? l2[i + 2] * x[i + 2] : 0);
    for (let i = 0; i < N; i++) { const y = 1.6 * x[i] - 0.6 * z[i] + u[i]; z[i] = y < lo[i] ? lo[i] : y > hi[i] ? hi[i] : y; u[i] = y - z[i]; }
  }
  const D = new Float32Array(N), KL = new Float32Array(N);
  for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); D[i] = clamp((x[a] + 2 * x[i] + x[b]) / 4, lo[i] - 0.15, hi[i] + 0.15); }
  for (let i = 1; i < N - 1; i++) KL[i] = K[i] / (1 - K[i] * D[i]) + (D[i + 1] - 2 * D[i] + D[i - 1]) / h2;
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

/** Empreinte du tracé : le navigateur vérifie qu'il a exactement la même route que le serveur. */
export function empreinte(route) {
  let h = 2166136261;
  for (const k of ['X', 'Y', 'Z', 'TH', 'HW', 'SF', 'RB', 'DG', 'LINE']) { const a = Float64Array.from(route[k]), o = new Uint32Array(a.buffer); for (let i = 0; i < o.length; i++) h = Math.imul(h ^ o[i], 16777619); }
  return h >>> 0;
}
