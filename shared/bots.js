// Équipes gérées par l'ordinateur : mêmes règles et même budget que les joueurs.
import { fiche, nettoyerSetup, coutSetup, BUDGET } from './catalog.js';
import { estimer, planConseille } from './estimate.js';
import { planDefaut } from './model.js';
import { RESERVE } from './regles.js';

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
