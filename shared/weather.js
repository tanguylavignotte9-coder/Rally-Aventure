// Météo : des masses de pluie qui se déplacent, du brouillard, du vent de sable, un sol qui sèche plus ou moins vite, le jour et la nuit.
// Tout est calculé à partir de la graine, du kilomètre et de l'heure : le serveur, les navigateurs et le simulateur voient le même temps.
import { noise2, noise1, smooth, clamp, lerp } from './rng.js';
import { BIOMES, STEP } from './route.js';
import { SOLEIL, METEO } from './regles.js';

/** Pluie en un point (km, h), de 0 à 1. Les masses dérivent dans le sens de la course. */
function averse(seed, km, h) {
  const x = km - METEO.derive * h;
  return smooth(METEO.averse[0], METEO.averse[1], noise2(x / 160, h / 5, seed + 71) * 0.75 + noise2(x / 55, h / 1.7, seed + 72) * 0.35);
}
const RETARDS = [0.4, 0.9, 1.7, 2.8]; // h : pluies passées dont le sol se souvient

/** heure : heure locale décimale depuis minuit du jour de départ (peut dépasser 24). */
export function meteo(route, s, heure, out = {}) {
  const { seed, BI, N } = route, km = s / 1000, h24 = ((heure % 24) + 24) % 24;
  // Caractère de la région, lissé sur quelques kilomètres
  let rt = 0, rb = 0, rs = 0; for (let k = -3; k <= 3; k++) { const b = BIOMES[BI[clamp(Math.round(s / STEP) + k * 160, 0, N - 1)]]; rt += b.temp / 7; rb += b.brume / 7; rs += b.sable / 7; }
  out.heure = h24;
  out.soleil = h24 > SOLEIL.lever - 1 && h24 < SOLEIL.coucher + 1 ? Math.sin(((h24 - SOLEIL.lever) / (SOLEIL.coucher - SOLEIL.lever)) * Math.PI) : -0.5;
  out.nuit = 1 - smooth(-0.12, 0.16, out.soleil);
  out.pluie = averse(seed, km, heure);
  const souffle = 0.5 + 0.5 * noise2(km / 90, heure / 3, seed + 74);
  // Le sol sèche vite au soleil et au vent, lentement la nuit
  const tau = lerp(METEO.sechage[0], METEO.sechage[1], clamp(0.6 * Math.max(0, out.soleil) + 0.5 * souffle, 0, 1));
  out.humide = out.pluie; for (const r of RETARDS) { const p = averse(seed, km, heure - r); if (p > 0) out.humide = Math.max(out.humide, p * Math.exp(-r / tau)); }
  out.vent = clamp(souffle + 0.35 * out.pluie, 0, 1);
  out.nuages = clamp(0.5 + 0.8 * noise2((km - METEO.derive * heure) / 160, heure / 5, seed + 71) + 0.4 * out.pluie, 0, 1);
  out.temp = 22 + rt + 10 * noise1(km / 300, seed + 73) + 11 * Math.sin(((h24 - 9.5) / 24) * 2 * Math.PI) - 8 * out.humide;
  // Brouillard : nuit et petit matin, air calme, mieux encore après la pluie. Vent de sable : vent fort sur sol sec
  const frais = 1 - smooth(0.05, 0.5, out.soleil);
  out.brume = frais * rb * smooth(0.2, 0.75, noise2(km / 75, heure / 3.5, seed + 75) + 0.35 * out.humide + 0.35 - 0.6 * souffle) * (1 - 0.6 * out.pluie);
  out.sable = rs * smooth(0.6, 0.85, souffle) * clamp(1 - 2 * out.humide, 0, 1);
  out.voile = Math.max(out.brume, out.sable);
  return out;
}

/** Temps qu'il fait, du plus gênant au plus calme. gene : il change la conduite. dans : pour écrire « entre dans… ». */
export const TEMPS = [
  { id: 'tempete', nom: 'Tempête de sable', dans: 'une tempête de sable', gene: true, si: (m) => m.sable > 0.45 },
  { id: 'orage', nom: 'Orage', dans: 'l’orage', gene: true, si: (m) => m.pluie > 0.72 },
  { id: 'brouillard', nom: 'Brouillard', dans: 'le brouillard', gene: true, si: (m) => m.brume > 0.4 },
  { id: 'pluie', nom: 'Pluie', dans: 'la pluie', gene: true, si: (m) => m.pluie > 0.25 },
  { id: 'mouille', nom: 'Sol mouillé', dans: 'une zone détrempée', gene: true, si: (m) => m.humide > 0.35 },
  { id: 'canicule', nom: 'Forte chaleur', dans: 'une zone de forte chaleur', gene: false, si: (m) => m.temp > 33 },
  { id: 'vent', nom: 'Vent fort', dans: 'le vent', gene: false, si: (m) => m.vent > 0.8 },
  { id: 'couvert', nom: 'Nuageux', dans: 'les nuages', gene: false, si: (m) => m.nuages > 0.62 },
  { id: 'clair', nom: 'Temps clair', dans: 'le beau temps', gene: false, si: () => true },
];
export const temps = (m) => TEMPS.find((t) => t.si(m));

const _m = {};
/**
 * Prévision pour l'heure `heure`, faite à l'heure `maintenant`. Plus l'échéance est lointaine, plus elle est étalée dans le temps, et plus l'horaire
 * annoncé peut être faux. risque : part des scénarios où le sol est mouillé ou la vue bouchée ; confiance : de 0 à 1 ; le reste est une moyenne.
 */
export function prevision(route, s, heure, maintenant) {
  const loin = Math.max(0, heure - maintenant), large = Math.min(METEO.flouMax, METEO.flou[0] + METEO.flou[1] * loin), faux = large * 0.7 * noise2(s / 120000, 0.5, route.seed + 99);
  const out = meteo(route, s, heure, {}); for (const k of ['pluie', 'humide', 'nuages', 'brume', 'sable']) out[k] = 0; let mouille = 0, bouche = 0;
  for (let k = -2; k <= 2; k++) { const m = meteo(route, s, heure + faux + (k * large) / 2, _m); for (const c of ['pluie', 'humide', 'nuages', 'brume', 'sable']) out[c] += m[c] / 5; mouille += m.humide > 0.35 ? 0.2 : 0; bouche += m.voile > 0.4 ? 0.2 : 0; }
  out.voile = Math.max(out.brume, out.sable); out.risquePluie = mouille; out.risqueVoile = bouche; out.risque = Math.max(mouille, bouche); out.confiance = clamp(1 - loin / METEO.confiance, 0, 1);
  return out;
}

/** Temps annoncé par une prévision : ce qui risque le plus de gêner, sinon l'état du ciel. */
export function tempsPrevu(m) {
  const T = (id) => TEMPS.find((t) => t.id === id);
  if (m.risque >= 0.35) return m.risqueVoile > m.risquePluie ? T(m.sable > m.brume ? 'tempete' : 'brouillard') : T(m.pluie > 0.6 ? 'orage' : m.pluie > 0.12 ? 'pluie' : 'mouille');
  return temps({ ...m, pluie: 0, humide: 0, brume: 0, sable: 0 });
}
/**
 * Bulletin : les passages de mauvais temps qui attendent l'équipe. prevu(i) : prévision au passage dans le secteur i, avec son heure `hp`.
 * decale : heures d'avance ou de retard qui feraient éviter le plus gros, ou null.
 */
export function bulletin(route, prevu, maintenant, i0 = 0) {
  const L = [];
  for (let i = i0; i < route.secteurs.length; i++) {
    const m = prevu(i), T = tempsPrevu(m); if (!T.gene) continue; const d = L.at(-1), famille = m.risqueVoile > m.risquePluie ? T.id : 'eau';
    if (d && d.i1 === i - 1 && d.famille === famille) { d.i1 = i; d.risque = Math.max(d.risque, m.risque); d.confiance = Math.min(d.confiance, m.confiance); if (TEMPS.indexOf(T) < TEMPS.indexOf(d.T)) d.T = T; } else L.push({ T, famille, i0: i, i1: i, hp: m.hp, risque: m.risque, confiance: m.confiance, decale: null });
  }
  for (const e of L) {
    const moy = (dh) => { let t = 0; for (let i = e.i0; i <= e.i1; i++) { const q = route.secteurs[i]; t += prevision(route, (q.s0 + q.s1) / 2, Math.max(maintenant, prevu(i).hp + dh), maintenant).risque; } return t / (e.i1 - e.i0 + 1); }, base = moy(0);
    for (const dh of [-1, 1, -2, 2]) { if (e.hp + dh < maintenant) continue; const r = moy(dh); if (base - r > 0.35 && (e.decale === null || r < e.reste - 0.2)) { e.decale = dh; e.reste = r; } }
  }
  return L;
}

/** Humidité moyenne du sol attendue sur les deux étapes qui suivent un bivouac : sert à choisir les pneus. */
export function humiditePrevue(route, b, heure, voir = (s, h) => prevision(route, s, h, heure).humide) {
  const fin = route.bivouacs[b.i + 2]?.s ?? route.total, n = 6; let t = 0; for (let k = 0; k < n; k++) { const d = ((k + 0.5) / n) * (fin - b.s); t += voir(b.s + d, heure + d / 75e3) / n; } return t;
}
