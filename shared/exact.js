// Fonctions mathématiques identiques au bit près sur toutes les machines.
// Math.sin, Math.cos, Math.log, Math.exp et ** ne donnent pas les mêmes derniers chiffres selon le moteur JavaScript.
// Sur un parcours généré de proche en proche, cet écart suffit à créer une autre route. Ici : + - * / uniquement.
const LN2H = 6.93147180369123816490e-1, LN2B = 1.90821492927058770002e-10, P2H = 1.57079632673412561417, P2B = 6.07710050650619224932e-11;

const serieSin = (x) => { const z = x * x; let t = x, s = x; for (let k = 2; k < 20; k += 2) { t *= -z / (k * (k + 1)); s += t; } return s; };
const serieCos = (x) => { const z = x * x; let t = 1, s = 1; for (let k = 1; k < 20; k += 2) { t *= -z / (k * (k + 1)); s += t; } return s; };
const quart = (x, q) => { const n = Math.round(x / (P2H + P2B)), r = x - n * P2H - n * P2B; switch ((((n + q) % 4) + 4) % 4) { case 0: return serieSin(r); case 1: return serieCos(r); case 2: return -serieSin(r); default: return -serieCos(r); } };
export const sin = (x) => quart(x, 0);
export const cos = (x) => quart(x, 1);

export function log(x) {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  let k = 0; while (x > 1.4142135623730951) { x /= 2; k++; } while (x < 0.7071067811865476) { x *= 2; k--; }
  const f = (x - 1) / (x + 1), z = f * f; let t = f, s = f; for (let n = 3; n < 28; n += 2) { t *= z; s += t / n; }
  return k * LN2H + (2 * s + k * LN2B);
}
export function exp(x) {
  if (x < -700) return 0; if (x > 700) return Infinity;
  const k = Math.round(x / (LN2H + LN2B)), r = x - k * LN2H - k * LN2B; let t = 1, s = 1; for (let n = 1; n < 18; n++) { t *= r / n; s += t; }
  for (let n = k; n > 0; n--) s *= 2; for (let n = k; n < 0; n++) s /= 2;
  return s;
}
/** a puissance b, pour a positif ou nul. */
export const pow = (a, b) => (a === 0 ? (b === 0 ? 1 : 0) : exp(b * log(a)));
