// Moteur et boîte de vitesses : puissance selon le régime, choix du rapport, embrayage, coupure, frein moteur.
// Mêmes fonctions pour la course, l'estimation, le wiki et le son. Régime u : de 0 à 1, 1 étant le régime maximal.
import { clamp, lerp } from './rng.js';

const EMBRAYAGE = 0.46; // en première, sous ce régime, l'embrayage patine et tient le moteur dans sa plage utile
export const PASSAGE = { bas: 0.66, ecart: 0.12, repos: 0.35, retro: 0.8, appui: 0.85, avance: 1.1 }; // régime de montée sans rien demander ; marge avant de redescendre ; s entre deux rapports ; demande supposée en freinant ; appui en virage qui interdit de changer ; s d'anticipation d'un freinage
const FREIN_MOTEUR = 0.17; // part de la puissance maximale absorbée, pied levé, au régime maximal

/** Rapport envoyé aux joueurs : 0 moteur au ralenti, 1 à 6 en marche avant, ou la marche arrière. */
export const MARCHE_ARRIERE = 9;
export const nomRapport = (b, code) => (!code ? 'N' : code === MARCHE_ARRIERE ? 'R' : b.variateur ? 'auto' : code === 1 ? '1re' : `${code}e`);
/** Part de la puissance maximale disponible au régime u. */
export const courbe = (b, u) => { if (u > 1.02 || u <= 0) return 0; const x = (u / b.pic) ** b.forme; return x * Math.exp(1 - x); };
/** Régime auquel monter d'un rapport à pleine charge : quand le suivant pousse autant, ou au rupteur. */
const croisements = new WeakMap();
const croisement = (b, k) => {
  let L = croisements.get(b); if (!L) croisements.set(b, (L = b.vitesses.slice(0, -1).map((v, i) => { let u = b.pic; while (u < 0.985 && courbe(b, u) > courbe(b, (u * v) / b.vitesses[i + 1])) u += 0.005; return u; })));
  return L[k];
};
export const seuilMontee = (b, k, demande) => lerp(PASSAGE.bas, croisement(b, k), clamp(demande, 0, 1));
/** Rapport suivant à engager, d'après la vitesse et ce que le pilote demande au moteur (0 à 1). Un rapport à la fois. */
export function choisir(b, k, v, demande) {
  if (b.variateur) return 0;
  if (k < b.vitesses.length - 1 && v / b.vitesses[k] > seuilMontee(b, k, demande)) return k + 1;
  return k > 0 && v / b.vitesses[k - 1] < seuilMontee(b, k - 1, demande) - PASSAGE.ecart ? k - 1 : k;
}
/** Régime du moteur. Le variateur le choisit librement entre ses deux démultiplications extrêmes. */
export function regime(b, k, v, demande) {
  const mini = b.ralenti / b.max, V = b.vitesses; v = Math.abs(v);
  if (b.variateur) return clamp(Math.min(lerp(0.42, b.pic, demande), Math.max(v / V[0], lerp(mini, EMBRAYAGE + 0.1, demande))), Math.max(mini, v / V[1]), 1);
  return Math.max(v / V[k], k === 0 ? lerp(mini, EMBRAYAGE, demande) : mini);
}
/** Force aux roues par watt de puissance maximale, gaz à fond. Embrayage qui patine : force constante jusqu'à l'arrêt. */
export function poussee(b, k, v) {
  if (b.variateur) { const bas = b.vitesses[0] * 0.8; return (courbe(b, v < bas ? b.pic * 0.8 : Math.max(b.pic, v / b.vitesses[1])) * b.rendement) / Math.max(v, bas); }
  const V = b.vitesses[k], u = v / V; return u >= EMBRAYAGE || k > 0 ? (courbe(b, u) * b.rendement) / Math.max(v, 1) : (courbe(b, EMBRAYAGE) * b.rendement) / (EMBRAYAGE * V);
}
/** Force de retenue du moteur, pied levé, en newtons. Nulle à basse vitesse : l'embrayage est ouvert. */
export function retenue(f, k, v) {
  const b = f.boite, V = b.variateur ? Math.max(b.vitesses[0], v / 0.55) : b.vitesses[k], u = v / V; if (v < 3) return 0;
  return (FREIN_MOTEUR * (b.variateur ? 0.6 : 1) * f.kw * 1000 * (0.3 + 0.7 * u)) / V;
}
/** Durée d'un changement de rapport, en secondes. Une boîte fatiguée ou qui claque se manie plus doucement. */
export const dureePassage = (b, usure, claque = false) => b.coupure * (1 + 1.5 * usure + (claque ? 1 : 0));
