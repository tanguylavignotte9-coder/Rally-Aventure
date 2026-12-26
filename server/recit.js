// Temps forts : ce qu'on raconterait à qui a manqué la course. Des faits publics, choisis parmi ce qui est vraiment arrivé.
import { RECIT } from '../shared/regles.js';

const MARQUANTS = /^(signale|est en panne|est planté|a un équipier)/; // les crevaisons et petites fautes restent dans le fil

export class Recit {
  constructor() { this.faits = []; this.tete = null; this.rival = null; this.tour = 0; this.duels = new Map(); this.etapes = 0; }
  noter(R, genre, txt, car = null, autre = null) { this.faits.push({ t: Math.round(R.t), s: Math.round(car?.s ?? 0), id: car?.id ?? null, autre: autre?.id ?? null, genre, txt }); }
  /** Reçoit chaque événement du fil. */
  evenement(R, e) {
    const qui = (id) => R.cars.find((x) => x.id === id), c = qui(e.id);
    if (e.type === 'course') this.noter(R, 'depart', 'La course est lancée.');
    else if (e.type === 'incident' && MARQUANTS.test(e.txt)) this.noter(R, 'incident', `${e.txt}.`, c);
    else if (e.type === 'meteo') { const t = R.cars.reduce((a, x) => (x.etat !== 'fini' && (!a || x.s > a.s) ? x : a), null); this.noter(R, 'meteo', `${e.txt}.`); this.faits.at(-1).s = Math.round(t?.s ?? 0); }
    else if (e.type === 'double') this.duel(R, c, qui(e.autre));
    else if (e.type === 'arrivee' && c.etat === 'fini' && R.phase === 'course') { const n = R.cars.filter((x) => x.tFin !== null).length; if (n <= 3 || c.joueur) this.noter(R, 'arrivee', n === 1 ? 'franchit la ligne le premier.' : 'franchit la ligne.', c); }
  }
  /** Deux équipes qui se redoublent plusieurs fois en peu de temps. */
  duel(R, a, b) {
    const k = [a.id, b.id].sort((x, y) => x - y).join(), L = (this.duels.get(k) ?? []).filter((t) => R.t - t < RECIT.duel[1]); L.push(R.t); this.duels.set(k, L);
    if (L.length === RECIT.duel[0]) this.noter(R, 'duel', `et ${b.nom} se rendent coup pour coup : ${L.length} dépassements.`, a, b);
  }
  /** À appeler souvent : changements de tête qui durent, et vainqueurs d'étape une fois tout le monde passé. */
  suivre(R) {
    if (R.t < this.tour) return; this.tour = R.t + 60; const cl = R.classement(), un = cl[0]?.car; if (!un || cl[0].ecart === null) return;
    if (un !== this.rival?.car) this.rival = { car: un, t: R.t }; else if (un !== this.tete && R.t - this.rival.t >= RECIT.tete) { this.noter(R, 'tete', this.tete ? `prend la tête à ${this.tete.nom}.` : 's’installe en tête.', un, this.tete); this.tete = un; }
    const B = R.route.bivouacs, fin = (k) => (k < B.length ? B[k].s + 400 : R.route.total), k = this.etapes; if (k > B.length || !R.cars.every((c) => c.tFin !== null || (k < B.length && c.s > fin(k)))) return;
    const T = (c, j) => (j < 0 ? 0 : j === B.length ? c.tFin : R.passeA(c, fin(j))), L = R.cars.map((c) => ({ c, d: T(c, k) - T(c, k - 1) })).sort((a, b) => a.d - b.d); this.etapes++; if (L.length < 2) return;
    this.noter(R, 'etape', `gagne l’étape ${k + 1}, arrêts compris, ${L[1].d - L[0].d < 60 ? 'moins d’une minute' : `${Math.round((L[1].d - L[0].d) / 60)} min`} devant ${L[1].c.nom}.`, L[0].c, L[1].c); this.faits.at(-1).s = Math.round(k < B.length ? B[k].s - 1 : R.route.total);
  }
}
