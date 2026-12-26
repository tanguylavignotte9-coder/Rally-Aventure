// Tous les sons du jeu, calculés par le code : aucun fichier audio. Fonctions pures (tableaux d'échantillons), donc testables sans navigateur.
// Une boucle se referme sans cassure : grains et filtres y tournent en rond.
import { rng, clamp } from '../../shared/rng.js';
import { VEHICULES } from '../../shared/catalog.js';

export const TAUX = 32000; // échantillons par seconde
const PI2 = Math.PI * 2;

// ---- Outils ----
/** Filtre du second ordre. En boucle, un premier tour à vide lui donne l'état qu'il aura à la fin. */
export function filtre(x, type, f, q = 0.7, boucle = true) {
  const w = (PI2 * Math.min(f, TAUX * 0.45)) / TAUX, c = Math.cos(w), a = Math.sin(w) / (2 * q), a0 = 1 + a, a1 = (-2 * c) / a0, a2 = (1 - a) / a0;
  const b = type === 'bas' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'haut' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [a, 0, -a], b0 = b[0] / a0, b1 = b[1] / a0, b2 = b[2] / a0;
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let tour = boucle ? 0 : 1; tour < 2; tour++) for (let i = 0; i < x.length; i++) { const e = x[i], s = b0 * e + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = e; y2 = y1; y1 = s; y[i] = s; }
  return y;
}
const vide = (s) => new Float32Array(Math.round(s * TAUX));
const bruit = (s, r) => { const x = vide(s); for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1; return x; };
const plus = (x, y, g = 1) => { const n = Math.min(x.length, y.length); for (let i = 0; i < n; i++) x[i] += y[i] * g; return x; };
/** Met au niveau voulu (puissance moyenne pour une boucle, crête pour un son bref), sans jamais saturer. */
export function niveau(x, { moyen, crete }) {
  let m = 0, s = 0; for (const v of x) { m = Math.max(m, Math.abs(v)); s += v * v; }
  const g = moyen ? Math.min(moyen / (Math.sqrt(s / x.length) || 1), 0.98 / (m || 1)) : crete / (m || 1); for (let i = 0; i < x.length; i++) x[i] *= g; return x;
}
/** Petit choc résonant ajouté au temps t. */
function grain(x, t, f, tenue, amp, boucle = true) {
  const i0 = Math.floor(t * TAUX), n = Math.floor(tenue * 6 * TAUX), k = PI2 * f / TAUX, d = Math.exp(-1 / (tenue * TAUX)); let e = amp;
  for (let i = 0; i < n; i++) { let j = i0 + i; if (j >= x.length) { if (!boucle) return; j %= x.length; } x[j] += e * Math.sin(k * i) * Math.min(1, i / 6); e *= d; }
}
const grains = (x, r, parS, f, tenue, amp) => { const s = x.length / TAUX; for (let n = Math.round(parS * s); n--; ) grain(x, r() * s, f[0] * (f[1] / f[0]) ** r(), tenue * (0.6 + 0.8 * r()), amp * r() ** 3); return x; };
/** Enveloppe : montée, puis chute exponentielle, et fin toujours à zéro. */
const env = (x, montee, chute) => { const n = x.length, m = montee * TAUX; for (let i = 0; i < n; i++) x[i] *= Math.min(1, i / Math.max(1, m)) * Math.exp(-Math.max(0, i - m) / (chute * TAUX)) * Math.min(1, (n - 1 - i) / 400); return x; };
/** Onde à hauteur variable : f(u) en Hz, u de 0 à 1. */
const onde = (s, f, forme) => { const x = vide(s); let p = 0; for (let i = 0; i < x.length; i++) { p += f(i / x.length) / TAUX; x[i] = forme(p % 1); } return x; };
const scie = (p) => 2 * p - 1, sinus = (p) => Math.sin(PI2 * p);

// ---- Moteurs ----
// allumages : angle de chaque cylindre sur un cycle de 720°, et rangée d'échappement. tuyaux : résonances de la ligne, en Hz. Ralenti, régime maximal et durée de coupure viennent du catalogue.
const regulier = (n, rangs) => Array.from({ length: n }, (_, k) => [(k * 720) / n, rangs?.[k] ?? 0]);
export const MOTEURS = {
  fennec: { nom: 'trois cylindres turbo', allumages: regulier(3), tuyaux: [[145, 3, 0.7], [420, 4, 1], [980, 3, 0.75], [2300, 2, 0.35]], durete: 1.5, turbo: 0.55 },
  sirocco: { nom: 'six cylindres en V', allumages: regulier(6, [0, 1, 0, 1, 0, 1]), tuyaux: [[110, 3, 0.8], [330, 4, 1], [760, 3, 0.7], [1750, 2, 0.4]], durete: 1.9, turbo: 0.35 },
  atlas: { nom: 'cinq cylindres turbo', allumages: regulier(5), tuyaux: [[95, 3, 0.9], [265, 4, 1], [610, 3, 0.8], [1450, 2, 0.35]], durete: 1.7, turbo: 1 },
  harmattan: { nom: 'V8', allumages: regulier(8, [0, 1, 0, 0, 1, 0, 1, 1]), tuyaux: [[72, 3, 1.1], [190, 3, 1], [470, 3, 0.7], [1200, 2, 0.3]], durete: 1.4, turbo: 0 },
};
for (const v of VEHICULES) Object.assign(MOTEURS[v.id], { ralenti: v.boite.ralenti, max: v.boite.max, coupure: v.boite.coupure });
export const COUCHES = 5;
/** Régime auquel chaque couche est enregistrée, du ralenti au maximum. */
export const regimeCouche = (m, k) => m.ralenti * (m.max / m.ralenti) ** (k / (COUCHES - 1));
/** Aucune note ne garde plus d'un quart de l'énergie, sinon le moteur sonne comme un orgue ; la note des explosions garde une présence minimale. */
function partager(x, cycles, cylindres) {
  const N = x.length; for (let passe = 0; passe < 3; passe++) {
    let tot = 0; for (const v of x) tot += v * v;
    for (let h = 1; h <= cylindres * 4; h++) {
      const w = (PI2 * h * cycles) / N, cw = Math.cos(w), sw = Math.sin(w); let a = 0, b = 0, c = 1, s = 0; for (let i = 0; i < N; i++) { a += x[i] * c; b += x[i] * s; const t = c * cw - s * sw; s = s * cw + c * sw; c = t; }
      const part = (2 * (a * a + b * b)) / N / tot, mini = h === cylindres ? 0.12 : 0, vise = part > 0.25 ? 0.2 : part < mini ? mini : 0; if (!vise || part < 1e-6) continue;
      const k = ((Math.sqrt(vise / part) - 1) * 2) / N; c = 1; s = 0; for (let i = 0; i < N; i++) { x[i] += k * (a * c + b * s); const t = c * cw - s * sw; s = s * cw + c * sw; c = t; }
    }
  }
}
/**
 * Boucle d'un nombre entier de cycles à un régime donné, en charge ou pied levé. Chaque explosion est une bouffée de pression
 * que la ligne d'échappement fait résonner ; aucun cylindre n'est tout à fait pareil. Renvoie aussi le régime exact de la boucle.
 */
export function moteur(id, couche, enCharge) {
  const M = MOTEURS[id], r = rng(id.length * 97 + couche * 7 + (enCharge ? 1 : 0)), rpm = regimeCouche(M, couche), cycle = (120 / rpm) * TAUX, n = Math.max(4, Math.round((0.75 * TAUX) / cycle)), N = Math.round(cycle * n), L = N / n;
  const pression = new Float32Array(N), souffle = new Float32Array(N), cyl = M.allumages.map(() => 0.72 + 0.56 * r()), tau = clamp(L / M.allumages.length / 11, 5, 42);
  for (let c = 0; c < n; c++) M.allumages.forEach(([ang, rang], j) => {
    const a = cyl[j] * (1 + (r() - 0.5) * (enCharge ? 0.1 : 0.45)), i0 = (c + ang / 720) * L + rang * 0.0011 * TAUX + (r() - 0.5) * L * 0.004, m = Math.floor(tau * 9);
    for (let i = 0; i < m; i++) { const u = i / tau, p = a * (u * Math.exp(1 - u) - 0.32 * (u / 2.6) * Math.exp(1 - u / 2.6)), k = (Math.floor(i0) + i + N) % N; pression[k] += p; souffle[k] += Math.abs(p) * (r() * 2 - 1); }
  });
  const x = new Float32Array(N); for (const [f, q, g] of M.tuyaux) plus(x, filtre(pression, 'bande', f, q), g * (enCharge ? 1 : f > 500 ? 0.4 : 1));
  plus(x, filtre(pression, 'bas', 260), 0.3); niveau(x, { moyen: 0.3 });
  const d = M.durete * (enCharge ? 1.7 : 0.8); for (let i = 0; i < N; i++) x[i] = Math.tanh(x[i] * d + 0.12 * d * x[i] * x[i]);
  plus(x, niveau(filtre(souffle, 'bande', 1900, 0.6), { moyen: 1 }), enCharge ? 0.09 + 0.025 * couche : 0.05);
  partager(x, n, M.allumages.length); return { x: niveau(filtre(x, 'haut', 32), { moyen: 0.22 }), rpm: (n * 120 * TAUX) / N };
}

// ---- Boucles : sols, météo, lieux ----
const roulement = (r, f, s = 2.4) => filtre(filtre(bruit(s, r), 'bas', f), 'haut', 35);
export const BOUCLES = {
  // Pneus, dans l'ordre des sols de route.js. Enregistrés à VREF m/s, puis accélérés ou ralentis.
  sable: (r) => plus(plus(niveau(roulement(r, 240), { moyen: 0.2 }), niveau(filtre(bruit(2.4, r), 'bande', 1300, 0.5), { moyen: 1 }), 0.07), grains(vide(2.4), r, 260, [700, 1600], 0.002, 0.25)),
  gravier: (r) => plus(niveau(roulement(r, 320), { moyen: 0.1 }), niveau(grains(vide(2.4), r, 1500, [900, 5200], 0.0016, 1), { moyen: 0.2 })),
  roche: (r) => plus(plus(niveau(roulement(r, 200), { moyen: 0.14 }), niveau(grains(vide(2.4), r, 42, [90, 260], 0.022, 1), { moyen: 0.16 })), niveau(grains(vide(2.4), r, 420, [1200, 4200], 0.0018, 1), { moyen: 0.1 })),
  terre: (r) => plus(plus(niveau(roulement(r, 420), { moyen: 0.2 }), niveau(grains(vide(2.4), r, 520, [500, 2600], 0.002, 1), { moyen: 0.08 })), niveau(grains(vide(2.4), r, 18, [70, 150], 0.03, 1), { moyen: 0.07 })),
  dur: (r) => plus(plus(niveau(filtre(bruit(2.4, r), 'bande', 420, 0.6), { moyen: 0.18 }), sculptures(r), 0.35), grains(vide(2.4), r, 160, [900, 3200], 0.0016, 0.3)),
  goudron: (r) => plus(niveau(filtre(bruit(2.4, r), 'bande', 880, 0.8), { moyen: 0.16 }), sculptures(r), 0.9),
  crissement: (r) => { const s = 1.6, x = vide(s); for (const [f, g] of [[810, 1], [1130, 0.6], [1640, 0.45], [2430, 0.2]]) { const n = Math.round(f * s), m = 9 + Math.round(r() * 6); for (let i = 0; i < x.length; i++) { const u = i / x.length; x[i] += g * Math.sin(PI2 * n * u + 7 * Math.sin(PI2 * m * u) + 3 * Math.sin(PI2 * 31 * u)) * (0.75 + 0.25 * Math.sin(PI2 * 17 * u)); } } return plus(x, filtre(bruit(s, r), 'bande', 1500, 1), 1.2); },
  derapage: (r) => plus(niveau(filtre(bruit(2, r), 'bande', 1500, 0.45), { moyen: 0.14 }), niveau(grains(vide(2), r, 2600, [1100, 6000], 0.0013, 1), { moyen: 0.18 })),
  eau: (r) => plus(niveau(filtre(filtre(bruit(2.4, r), 'haut', 500), 'bas', 5200), { moyen: 0.16 }), niveau(grains(vide(2.4), r, 700, [600, 2600], 0.004, 1), { moyen: 0.1 })),
  vent: (r) => plus(niveau(filtre(bruit(6, r), 'bande', 260, 0.45), { moyen: 0.2 }), niveau(filtre(bruit(6, r), 'bande', 900, 2.5), { moyen: 0.05 })),
  sifflement: (r) => niveau(filtre(filtre(bruit(5, r), 'haut', 2400), 'bas', 7500), { moyen: 0.2 }),
  pluie: (r) => plus(niveau(filtre(bruit(5, r), 'haut', 1800), { moyen: 0.09 }), niveau(grains(vide(5), r, 900, [1400, 6500], 0.0016, 1), { moyen: 0.12 })),
  toit: (r) => niveau(grains(vide(4), r, 130, [380, 1500], 0.006, 1), { moyen: 0.16 }),
  grillons: (r) => { const s = 4, x = vide(s); for (let v = 0; v < 7; v++) { const f = 3900 + 1300 * r(), nb = 7 + Math.floor(r() * 5), ph = r(), g = 0.3 + 0.7 * r(); for (let k = 0; k < nb; k++) for (let c = 0; c < 4; c++) grain(x, (((k + ph) / nb) * s + c * 0.021) % s, f, 0.0045, g); } return x; },
  cigales: (r) => { const s = 3, x = filtre(filtre(bruit(s, r), 'bande', 5200, 5), 'bande', 5600, 3); for (let i = 0; i < x.length; i++) { const u = i / x.length; x[i] *= (0.4 + 0.6 * Math.abs(Math.sin(PI2 * 60 * s * u))) * (0.8 + 0.2 * Math.sin(PI2 * u)); } return x; },
  foule: (r) => {
    const s = 5, x = vide(s), N = x.length;
    for (let v = 0; v < 18; v++) {
      const n = Math.round((r() < 0.5 ? 115 : 205) * (0.85 + 0.4 * r()) * s), syl = Math.round((3 + 2.5 * r()) * s), tour = 1 + Math.floor(r() * 3), a = r() * 6, b = r() * 6, y = vide(s); let e = 0, p = 0, dp = 0;
      for (let i = 0; i < N; i++) { if (!(i & 63)) { const u = i / N; e = Math.max(0, Math.sin(PI2 * syl * u + a)) * Math.max(0, 0.2 + Math.sin(PI2 * tour * u + b)); dp = (n / N) * (1 + 0.06 * Math.sin(PI2 * tour * 4 * u)); } p = (p + dp) % 1; y[i] = e * scie(p); }
      plus(x, filtre(y, 'bande', 450 + 400 * r(), 3)); plus(x, filtre(y, 'bande', 1300 + 900 * r(), 4), 0.6);
    }
    return plus(niveau(x, { moyen: 0.2 }), niveau(filtre(bruit(s, r), 'bande', 700, 0.5), { moyen: 0.03 }));
  },
  groupe: (r) => { const s = 2, x = vide(s); for (let k = 0; k < 50 * s; k++) grain(x, k / 50, 95, 0.006, 0.8 + 0.3 * r()); return plus(filtre(x, 'bas', 700), filtre(bruit(s, r), 'bande', 420, 1), 0.12); },
  helico: (r) => { const s = 2, x = vide(s), b = filtre(bruit(s, r), 'bas', 900), n = 11 * s; for (let i = 0; i < x.length; i++) { const u = ((i / x.length) * n) % 1; x[i] = b[i] * (0.25 + 1.6 * Math.exp(-u * 7)) + 0.5 * Math.exp(-u * 9) * Math.sin(PI2 * 62 * (u / 11)); } return plus(niveau(x, { moyen: 0.2 }), onde(s, () => 1840, sinus), 0.012); },
  boite: () => { const s = 1, x = vide(s); for (const [f, g] of [[600, 1], [1200, 0.35], [1186, 0.3], [1800, 0.15]]) for (let i = 0; i < x.length; i++) x[i] += g * Math.sin((PI2 * f * i) / x.length); return x; },
  turbine: (r) => plus(onde(1, () => 3000, sinus), filtre(bruit(1, r), 'bande', 3000, 6), 0.8),
};
/** Ronflement des gros pavés de gomme sur un sol lisse. */
function sculptures(r) { const x = vide(2.4), n = 40 * 6; for (let k = 0; k < n; k++) grain(x, (k / n) * 2.4, 210 + 60 * (k % 3), 0.004, 0.8 + 0.4 * r()); return niveau(x, { moyen: 0.16 }); }
export const VREF = 22; // m/s auxquels les boucles de pneus sont calculées

// ---- Sons brefs ----
/** Voix d'un animal : cordes vocales, puis résonances de la gueule. */
function voix(r, s, f, formants, { rauque = 0, montee = 0.05, chute = 0.5, tremble = 0, hz = 0 } = {}) {
  const src = onde(s, (u) => f(u) * (1 + tremble * Math.sin(PI2 * hz * u * s) + rauque * 0.12 * (r() - 0.5)), scie); if (rauque) plus(src, bruit(s, r), rauque * 0.6);
  const x = vide(s); for (const [q, g] of formants) plus(x, filtre(src, 'bande', q, 5, false), g); return env(x, montee, chute);
}
const note = (x, t, f, tenue, g = 1) => { for (const [k, a] of [[1, 1], [2, 0.28], [3.01, 0.12]]) grain(x, t, f * k, tenue / k, g * a, false); return x; };
const etouffe = (r, s, f, chute, montee = 0.001) => env(filtre(bruit(s, r), 'bas', f, 0.8, false), montee, chute);
export const BREFS = {
  // Voiture
  choc: (r) => { const x = etouffe(r, 0.4, 260, 0.05); grain(x, 0, 62, 0.055, 0.9, false); grain(x, 0.004, 128, 0.03, 0.5, false); return x; },
  tole: (r) => { const x = vide(0.35); for (let k = 0; k < 9; k++) grain(x, r() * 0.03, 420 * (1 + k * 0.63 + 0.3 * r()), 0.03 / (1 + k * 0.3), 0.7, false); return plus(x, etouffe(r, 0.35, 3000, 0.02), 0.6); },
  caillou: (r) => { const x = vide(0.09); grain(x, 0, 1500, 0.006, 1, false); grain(x, 0, 3300, 0.004, 0.6, false); grain(x, 0.004, 640, 0.01, 0.5, false); return plus(x, etouffe(r, 0.09, 5000, 0.004), 0.4); },
  battement: (r) => { const x = etouffe(r, 0.16, 420, 0.028); grain(x, 0, 85, 0.03, 0.8, false); return x; },
  eclaboussure: (r) => plus(env(filtre(filtre(bruit(1.3, r), 'haut', 350, 0.7, false), 'bas', 4800, 0.7, false), 0.03, 0.3), etouffe(r, 1.3, 260, 0.09, 0.006), 1.3),
  petarade: (r) => { const x = etouffe(r, 0.22, 1500, 0.022); grain(x, 0, 140, 0.025, 0.9, false); return x; },
  decharge: (r) => { const s = 0.5, x = filtre(bruit(s, r), 'bande', 2600, 1, false); for (let i = 0; i < x.length; i++) x[i] *= 0.6 + 0.4 * Math.sin((PI2 * 34 * i) / TAUX); return env(x, 0.012, 0.11); },
  crabot: (r) => { const x = etouffe(r, 0.12, 1400, 0.01); grain(x, 0.002, 310, 0.012, 0.8, false); grain(x, 0.016, 880, 0.006, 0.4, false); return x; },
  demarreur: (r) => { const s = 1.1, x = vide(s); for (let k = 0; k < 8; k++) { grain(x, 0.06 + k * 0.105, 96, 0.03, 0.8, false); grain(x, 0.06 + k * 0.105, 410, 0.018, 0.4, false); } const sif = onde(s, (u) => 720 + 60 * Math.sin(PI2 * 9.5 * u), scie); plus(x, filtre(sif, 'bande', 1400, 1.5, false), 0.14); return plus(x, env(filtre(bruit(s, r), 'bande', 300, 1, false), 0.9, 0.08), 1.2); },
  // Lieux
  chevre: (r) => voix(r, 0.75, (u) => 330 * (1 - 0.18 * u), [[700, 1], [1500, 0.8], [2700, 0.35]], { rauque: 0.5, tremble: 0.07, hz: 11, chute: 0.35 }),
  mouton: (r) => voix(r, 1.0, (u) => 215 * (1 - 0.12 * u), [[620, 1], [1250, 0.7], [2300, 0.3]], { rauque: 0.5, tremble: 0.06, hz: 8.5, montee: 0.08, chute: 0.45 }),
  vache: (r) => voix(r, 2.0, (u) => 105 + 70 * Math.sin(Math.PI * Math.min(1, u * 1.15)), [[330, 1], [720, 0.7], [1600, 0.15]], { rauque: 0.25, montee: 0.3, chute: 0.8 }),
  dromadaire: (r) => voix(r, 1.7, (u) => 95 + 25 * Math.sin(u * 7), [[420, 1], [900, 0.6], [1900, 0.2]], { rauque: 1.2, tremble: 0.1, hz: 15, montee: 0.15, chute: 0.8 }),
  elephant: (r) => voix(r, 1.5, (u) => 420 + 380 * Math.sin(Math.PI * Math.min(1, u * 1.3)), [[850, 1], [1700, 0.9], [3000, 0.5]], { rauque: 1.1, tremble: 0.03, hz: 24, montee: 0.06, chute: 0.8 }),
  chien: (r) => { const x = vide(0.9); for (const t of [0, 0.34]) { const a = voix(r, 0.2, (u) => 420 * (1 - 0.45 * u), [[750, 1], [1500, 0.7]], { rauque: 1, montee: 0.012, chute: 0.06 }), i0 = Math.round(t * TAUX); for (let i = 0; i < a.length; i++) x[i0 + i] += a[i]; } return x; },
  oiseau: (r) => { const s = 1.1, x = vide(s), n = 3 + Math.floor(r() * 5), b = 2400 + 2300 * r(), g = 0.25 + 0.5 * r(); for (let k = 0; k < n; k++) { const l = 0.05 + 0.06 * r(), sens = r() < 0.5 ? -1 : 1, y = env(onde(l, (u) => b * (1 + sens * g * (u - 0.5) + 0.03 * Math.sin(PI2 * 40 * u * l * 10)), sinus), 0.008, l), i0 = Math.round((k / n) * (s - 0.16) * TAUX); for (let i = 0; i < y.length; i++) x[i0 + i] += y[i]; } return x; },
  rapace: (r) => env(plus(onde(1.3, (u) => 2900 - 1100 * u, sinus), filtre(bruit(1.3, r), 'bande', 2500, 4, false), 0.7), 0.05, 0.5),
  acclamation: (r) => { const s = 2.6, x = vide(s); for (let v = 0; v < 20; v++) { const f0 = (r() < 0.5 ? 190 : 330) * (0.85 + 0.4 * r()), a = voix(r, 0.7 + r() * 1.3, (u) => f0 * (1 + 0.35 * Math.sin(Math.PI * u)), [[720 + 260 * r(), 1], [1250 + 400 * r(), 0.8], [2700, 0.25]], { rauque: 0.5, montee: 0.12, chute: 0.6 }), i0 = Math.round(r() * 0.5 * TAUX); for (let i = 0; i < a.length && i0 + i < x.length; i++) x[i0 + i] += a[i]; } return env(plus(x, filtre(bruit(s, r), 'bande', 1700, 0.6, false), 0.25), 0.2, 1); },
  corne: () => env(plus(plus(filtre(onde(1.1, () => 311, scie), 'bas', 2600, 0.7, false), filtre(onde(1.1, () => 392, scie), 'bas', 2600, 0.7, false)), onde(1.1, () => 156, scie), 0.3), 0.03, 3),
  visseuse: (r) => { const s = 0.9, x = vide(s); for (let t = 0.05; t < 0.75; t += 0.034) { grain(x, t, 1250, 0.006, 0.7, false); grain(x, t, 2900, 0.004, 0.5, false); } return env(plus(x, filtre(onde(s, (u) => 190 + 60 * u, scie), 'bande', 900, 1, false), 0.35), 0.03, 1); },
  tonnerre: (r) => { const s = 5, x = filtre(filtre(bruit(s, r), 'bas', 170, 0.8, false), 'bas', 260, 0.7, false); let e = 0; const c = Array.from({ length: 7 }, () => [r() * 2.2, 0.4 + r()]); for (let i = 0; i < x.length; i++) { const t = i / TAUX; e = 0; for (const [t0, a] of c) if (t > t0) e += a * Math.exp(-(t - t0) / 0.7) * Math.min(1, (t - t0) / 0.05); x[i] *= e; } return env(x, 0.05, 2.5); },
  // Signaux de l'interface : timbres doux, tous dans la même gamme
  decision: () => { const x = vide(1.5); note(x, 0, 659, 0.16); note(x, 0.14, 784, 0.16); return note(x, 0.28, 988, 0.24); },
  alerte: () => { const x = vide(1); note(x, 0, 392, 0.12); return note(x, 0.17, 311, 0.2); },
  gagne: () => { const x = vide(0.7); note(x, 0, 784, 0.07, 0.7); return note(x, 0.08, 1175, 0.12, 0.7); },
  perd: () => { const x = vide(0.7); note(x, 0, 587, 0.07, 0.7); return note(x, 0.09, 440, 0.12, 0.7); },
  message: () => note(vide(0.5), 0, 880, 0.07, 0.6),
  radio: (r) => { const x = env(filtre(bruit(0.22, r), 'bande', 1900, 1.2, false), 0.004, 0.05); note(x, 0.03, 1320, 0.03, 0.4); return x; },
  depart: () => { const x = vide(2.2); for (const t of [0, 0.45, 0.9]) note(x, t, 523, 0.12); note(x, 1.35, 1047, 0.3); return note(x, 1.35, 784, 0.3, 0.6); },
  arrivee: () => { const x = vide(3); [[0, 523], [0.16, 659], [0.32, 784], [0.5, 1047], [0.86, 784], [1.02, 1047]].forEach(([t, f]) => { note(x, t, f, t > 1 ? 0.45 : 0.16); note(x, t, f / 2, 0.2, 0.4); }); return x; },
};
export const boucle = (nom) => niveau(BOUCLES[nom](rng(nom.length * 131 + nom.charCodeAt(0))), { moyen: 0.2 });
/** Plusieurs variantes d'un même son bref évitent l'effet de répétition. */
export const bref = (nom, variante = 0) => niveau(BREFS[nom](rng(nom.length * 57 + nom.charCodeAt(1) + variante * 1013)), { crete: 0.9 });
/** Écho d'un lieu : bruit qui s'éteint, plus sourd vers la fin. Un côté différent de l'autre donne la largeur. */
export function echo(s, cote, taux = TAUX) { const r = rng(400 + cote), x = bruit((s * taux) / TAUX, r); let y = 0; for (let i = 0; i < x.length; i++) { const u = i / x.length; y += (x[i] - y) * (0.55 - 0.45 * u); x[i] = i < 500 ? 0 : y * Math.exp(-5.5 * u); } return niveau(x, { moyen: 0.05 }); }
