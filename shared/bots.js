// Équipes gérées par l'ordinateur : mêmes règles et même budget que les joueurs.
import { fiche, nettoyerSetup, coutSetup, BUDGET } from './catalog.js';
import { estimer, planConseille } from './estimate.js';
import { planDefaut } from './model.js';
import { RESERVE, BOTS } from './regles.js';
import { prevision } from './weather.js';
import { clamp } from './rng.js';

export const NOMS_BOTS = ['Écurie Sirius', 'Team Khamsin', 'Garage du Port', 'Atlas Racing', 'Les Fennecs', 'Borealis Raid', 'Scuderia Vento', 'Équipe Mistral', 'Outback Union', 'Rallye Club 63', 'Dune & Fils', 'Cobalt Motorsport'];
export const COULEURS = ['#e63946', '#2a9df4', '#f4a62a', '#3fb56b', '#b45cd6', '#f2f2ee', '#22c1c3', '#ff7ab6', '#c9d62f', '#5a6cff', '#ff6b35', '#8d99ae', '#111827'];

const G = [
  { vehicule: 'atlas', moteur: 'standard', suspension: 'mixte', protection: 'blindee', phares: 'large', pieces: 'kit', secours: 2, stock: { sable: 1, mixte: 3, dur: 2, boue: 0 }, pneuDepart: 'mixte' },
  { vehicule: 'harmattan', moteur: 'fiable', suspension: 'raid', protection: 'blindee', phares: 'large', pieces: 'kit', secours: 2, stock: { sable: 0, mixte: 3, dur: 2, boue: 0 }, pneuDepart: 'mixte' },
  { vehicule: 'sirocco', moteur: 'standard', suspension: 'raid', protection: 'legere', phares: 'laser', pieces: 'kit', secours: 2, stock: { sable: 1, mixte: 3, dur: 2, boue: 0 }, pneuDepart: 'mixte' },
  { vehicule: 'fennec', moteur: 'course', suspension: 'raid', protection: 'blindee', phares: 'laser', pieces: 'atelier', secours: 3, stock: { sable: 1, mixte: 3, dur: 2, boue: 0 }, pneuDepart: 'mixte' },
  { vehicule: 'atlas', moteur: 'course', suspension: 'mixte', protection: 'legere', phares: 'large', pieces: 'mini', secours: 2, stock: { sable: 1, mixte: 3, dur: 2, boue: 0 }, pneuDepart: 'mixte' },
  { vehicule: 'sirocco', moteur: 'fiable', suspension: 'mixte', protection: 'blindee', phares: 'large', pieces: 'kit', secours: 2, stock: { sable: 1, mixte: 3, dur: 2, boue: 0 }, pneuDepart: 'dur' },
];
export function setupBot(n, rand) {
  const s = nettoyerSetup({ ...G[n % G.length], reservoir: rand() < 0.4 ? 'long' : 'court' });
  // Le reste du budget va d'abord au matériel, puis à quelques trains de pneus
  for (const [k, v] of [['phares', 'laser'], ['protection', 'blindee'], ['pieces', 'atelier'], ['moteur', 'course']].filter(() => rand() < 0.7)) { const m = { ...s, [k]: v }; if (coutSetup(m) <= BUDGET) s[k] = v; }
  while (coutSetup(s) + RESERVE.trainCout <= BUDGET && Object.values(s.stock).reduce((a, b) => a + b, 0) < 7) s.stock[rand() < 0.6 ? 'mixte' : 'dur']++;
  while (coutSetup(s) > BUDGET) { const k = Object.keys(s.stock).sort((a, b) => s.stock[b] - s.stock[a])[0]; if (!s.stock[k]) break; s.stock[k]--; }
  return s;
}
export function equipeBot(route, n, rand, opts) {
  // Chaque équipe hésite entre quelques voitures et garde celle qui lui paraît la mieux adaptée au parcours. Elle ne voit que la prévision.
  const x = rand(), essais = [n, n + 1 + Math.floor(rand() * (G.length - 1))].map((k) => setupBot(k, rand)), temps = (s) => { const f = fiche(s); return estimer(route, f, s, planDefaut(route, 2), opts).total * (1 + 0.02 * rand()); };
  const [A, B] = essais, setup = temps(A) <= temps(B) ? A : B, f = fiche(setup);
  const plan = planConseille(route, f, setup, x < 0.22 ? 'prudent' : x < 0.72 ? 'equilibre' : 'attaque', opts);
  if (rand() < 0.35) plan.regles.duel = 'defendre';
  plan.depart = ['devant', 'milieu', 'derriere'][Math.floor(rand() * 3)];
  plan.regles.pari = x < 0.72 ? 'prevision' : 'sec'; plan.regles.meteo = x < 0.4 ? 1 : 0;
  return { setup, f, plan, audace: rand() };
}

/**
 * Les équipes de l'ordinateur réagissent à la course : elles chassent, se défendent, gèrent, et revoient leurs consignes quand le ciel change.
 * Elles n'ont que ce que voit un joueur : le classement et la prévision. Tout passe par l'allure et les consignes. R : course avec `classement()`.
 */
export function animer(R) {
  if (R.t < (R.tAnime ?? BOTS.tenue / 2)) return; R.tAnime = R.t + BOTS.pas; const L = R.classement(), n = L.length;
  L.forEach(({ car: c, ecart }, i) => {
    if (c.joueur || c.etat === 'fini' || ecart === null) return;
    const k = c.secteur(R), A = L[i - 1], B = L[i + 1], dA = A ? ecart - A.ecart : Infinity, dB = B && B.ecart !== null ? B.ecart - ecart : Infinity, audace = c.audace ?? 0.5;
    const revient = B && c.vuB?.id === B.car.id && c.vuB.d - dB > 15; c.vuB = { id: B?.car.id, d: dB };
    adapter(c, R, k); if (c.humeur && R.t < c.humeur.fin) { ordonner(c, k); return; }
    const frais = c.e.fatigue < BOTS.frais[0] && Math.max(...Object.values(c.e.dmg)) < BOTS.frais[1] && !c.e.avarie, h = (al, chance, txt) => (c.rand() < chance ? { al, txt, fin: R.t + BOTS.tenue } : { al: 0, fin: R.t + BOTS.tenue / 2 });
    let x = null;
    if (frais && c.s > R.route.total * BOTS.finale && i > n / 2) x = h(1, audace, 'attaque pour remonter au classement');
    else if (frais && dB < BOTS.menace && revient) x = h(1, 0.2 + 0.6 * audace, `hausse le rythme : ${B.car.nom} revient`);
    else if (frais && dA < BOTS.chasse && A.car.etat !== 'fini') x = h(1, 0.1 + 0.5 * audace, `hausse le rythme pour reprendre ${A.car.nom}`);
    else if (dB > BOTS.calme && (i === 0 || dA > BOTS.calme)) x = h(-1, 0.8 - 0.6 * audace, i === 0 ? 'lève le pied et gère son avance' : 'lève le pied pour ménager la voiture');
    if (x?.txt) c.noter(R, x.txt, 'rival'); c.humeur = x; ordonner(c, k);
  });
}
/** Un cran de plus ou de moins que le plan, pour ce secteur. L'allure maximale reste réservée à ceux qui l'avaient prévue. */
function ordonner(c, k) { const p = c.plan.secteurs[k].al, d = c.humeur?.al ?? 0; c.ordre = d ? { al: clamp(p + d, 0, Math.max(p, 3)), jusque: k + 1 } : null; }
/** Mauvais temps annoncé sur les prochains secteurs : les prudents lèvent le pied et prévoient des pneus de pluie, les audacieux attendent de voir. */
function adapter(c, R, k) {
  c.consignes ??= { pari: c.plan.regles.pari, meteo: c.plan.regles.meteo }; const h = R.heureActuelle, S = R.route.secteurs.slice(k, k + 4);
  const pire = Math.max(...S.map((q) => { const s = Math.max(c.s, (q.s0 + q.s1) / 2); return prevision(R.route, s, h + (s - c.s) / 72e3, h).risque; })), menace = pire > BOTS.ciel, prudent = (c.audace ?? 0.5) < 0.6;
  c.plan.regles.pari = menace && prudent ? 'pluie' : c.consignes.pari; c.plan.regles.meteo = menace && prudent ? Math.max(1, c.consignes.meteo) : c.consignes.meteo;
}
