// Météo : pluie, température, vent, jour/nuit, en fonction du kilomètre et de l'heure locale.
import { noise2, noise1, smooth, clamp } from './rng.js';
import { SOLEIL } from './regles.js';

/** heure : heure locale décimale depuis minuit du jour de départ (peut dépasser 24). */
export function meteo(seed, s, heure, out = {}) {
  const km = s / 1000, h24 = ((heure % 24) + 24) % 24;
  const n = noise2(km / 160, heure / 5, seed + 71) * 0.75 + noise2(km / 55, heure / 1.7, seed + 72) * 0.35;
  out.pluie = smooth(0.3, 0.72, n);
  const avant = noise2(km / 160, (heure - 0.7) / 5, seed + 71) * 0.75 + noise2(km / 55, (heure - 0.7) / 1.7, seed + 72) * 0.35;
  out.humide = Math.max(out.pluie, smooth(0.3, 0.72, avant) * 0.8);
  out.nuages = clamp(0.5 + n, 0, 1);
  out.soleil = Math.sin(((h24 - SOLEIL.lever) / (SOLEIL.coucher - SOLEIL.lever)) * Math.PI) * (h24 > SOLEIL.lever - 1 && h24 < SOLEIL.coucher + 1 ? 1 : -1);
  if (h24 <= SOLEIL.lever - 1 || h24 >= SOLEIL.coucher + 1) out.soleil = -0.5;
  out.nuit = 1 - smooth(-0.12, 0.16, out.soleil);
  out.temp = 22 + 10 * noise1(km / 300, seed + 73) + 11 * Math.sin(((h24 - 9.5) / 24) * 2 * Math.PI) - 8 * out.humide;
  out.vent = 0.5 + 0.5 * noise2(km / 90, heure / 3, seed + 74);
  out.heure = h24;
  return out;
}

/** Prévision : juste à court terme, de plus en plus floue à longue échéance. */
export function prevision(seed, s, heure, maintenant) {
  const m = meteo(seed, s, heure), flou = clamp((heure - maintenant) / 24, 0, 1);
  const err = noise2(s / 70000, heure / 2.5, seed + 99) * 0.5 * flou;
  m.risque = clamp(Math.max(m.pluie, m.humide * 0.8) * (1 - flou * 0.45) + err * 0.8 + flou * 0.12, 0, 1);
  return m;
}
