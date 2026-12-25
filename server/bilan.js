// Bilan d'une équipe arrivée : l'estimation du départ face à la course réelle. Des faits et des comparaisons, jamais de conseil.
import { dureeIncident, PANNES } from '../shared/model.js';
import { AVARIES } from '../shared/regles.js';

/** Postes de temps : genres d'arrêt regroupés. « file » est compris dans l'arrêt au bivouac et montré à part. */
const POSTES = [['bivouac', 'Bivouacs : travail et repos'], ['file', 'Bivouacs : attente'], ['crevaison', 'Crevaisons'], ['erreur', 'Erreurs de route'], ['atelier', 'Réparations en chemin'], ['autre', 'Autres arrêts']];
export const GROUPES = { bivouac: ['bivouac'], file: ['file'], crevaison: ['crevaison', 'meche'], erreur: ['erreur'], atelier: ['mecanique', 'avarie'], autre: ['pression', 'repos', 'attente', 'panne', 'enlise'] };

function postes(c) {
  const p = {}; for (const [k, L] of Object.entries(GROUPES)) p[k] = L.reduce((a, g) => a + (c.compte[g]?.[1] ?? 0), 0);
  p.bivouac -= p.file; p.route = c.tFin - Object.values(p).reduce((a, x) => a + x, 0); return p;
}

export function bilan(R, joueur) {
  const c = R.cars.find((x) => x.joueur === joueur); if (!c || c.tFin === null || !c.prevu) return null;
  const finis = R.cars.filter((x) => x.tFin !== null).sort((a, b) => a.tFin - b.tFin), autres = finis.filter((x) => x !== c), P = c.prevu, S = R.route.secteurs, moi = postes(c), rond = Math.round;
  const L = autres.map(postes), un = finis[0] !== c ? postes(finis[0]) : null, f = c.f, nb = (g) => c.compte[g]?.[0] ?? 0;
  // Un bivouac est à cheval sur la limite de deux secteurs : on relève les temps juste après, et l'arrêt compte toujours dans le secteur qui y mène
  const bornes = (x) => S.map((q, k) => (k === S.length - 1 ? x.tFin : x.s > q.s1 + 400 ? R.passeA(x, q.s1 + 400) : Infinity)), tMoi = bornes(c), tUn = bornes(finis[0]), tous = R.cars.filter((x) => x !== c).map((x) => bornes(x).map((t) => t ?? Infinity));
  const tEst = P.secteurs.map((x) => x.tFin); for (const a of P.arrets) tEst[R.route.bivouacs[a.b].secteur - 1] += a.duree;
  // Ce que l'estimation du départ comptait en moyenne pour chaque poste
  const est = { bivouac: P.tempsArret - P.arrets.reduce((a, x) => a + x.detail.attente, 0), file: P.arrets.reduce((a, x) => a + x.detail.attente, 0), crevaison: P.crevaisons * dureeIncident('crevaison', f), erreur: P.erreurs * dureeIncident('erreur', f), atelier: P.avaries * AVARIES.cout[1] * dureeIncident('avarie', f), autre: P.pressions * dureeIncident('pression', f) };
  est.route = P.total - Object.values(est).reduce((a, x) => a + x, 0);
  const ligne = (k, nom) => ({ nom, moi: rond(moi[k]), prevu: rond(est[k]), autres: L.length ? rond(L.reduce((a, p) => a + p[k], 0) / L.length) : null, premier: un && rond(un[k]) });
  const avaries = c.journal.filter((j) => PANNES.some((p) => j.txt === `signale : ${p.nom.toLowerCase()}`)).length;
  const chance = [['Crevaisons', nb('crevaison') + nb('meche'), c.attendu.crevaison, dureeIncident('crevaison', f)], ['Avaries', avaries, c.attendu.avarie, AVARIES.cout[0] + AVARIES.cout[1] * dureeIncident('avarie', f)], ['Erreurs de route', nb('erreur'), c.attendu.erreur, dureeIncident('erreur', f)]].map(([nom, eu, attendu, cout]) => ({ nom, eu, attendu: Math.round(attendu * 10) / 10, temps: rond((eu - attendu) * cout) }));
  return {
    t: 'bilan', complet: finis.length === R.cars.length, arrives: finis.length, partants: R.cars.length, place: finis.indexOf(c), premier: finis[0].nom, total: rond(c.tFin), ecart: rond(c.tFin - finis[0].tFin),
    prevu: { total: rond(P.total), min: rond(P.min), max: rond(P.max), arrets: P.arrets.length, sorties: Math.round(P.sorties * 10) / 10 }, arrets: nb('bivouac'), sorties: c.nbSorties, tetes: c.nbTetes, doubles: c.nbDoubles,
    secteurs: S.map((q, k) => {
      const d = (T) => rond(T[k] - (k ? T[k - 1] : 0));
      return { reel: d(tMoi), prevu: d(tEst), premier: d(tUn), place: tous.filter((T) => T[k] < tMoi[k]).length };
    }),
    postes: [ligne('route', 'Sur la route'), ...POSTES.map(([k, n]) => ligne(k, n))], chance, mouille: { reel: c.kmMouilles / c.chrono.length, prevu: P.secteurs.reduce((a, x) => a + (x.humide > 0.35 ? 1 : 0), 0) / P.secteurs.length },
    decisions: c.journal.filter((j) => j.type === 'decision').map((j) => ({ t: rond(j.t), km: rond(j.s / 1000), txt: j.txt })),
  };
}
