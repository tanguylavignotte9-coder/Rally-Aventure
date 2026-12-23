import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoute, racingLine, BIOMES, STEP } from '../shared/route.js';
import { Car, collisions, DT } from '../shared/car.js';
import { equipeBot, setupBot } from '../shared/bots.js';
import { fiche, SETUP_DEFAUT, coutSetup, nettoyerSetup, BUDGET } from '../shared/catalog.js';
import { estimer, planConseille } from '../shared/estimate.js';
import * as M from '../shared/model.js';
import { rng } from '../shared/rng.js';
import { Race } from '../server/race.js';

const route = racingLine(buildRoute(7));
const rouler = (cars, stop, max = 6 * 3600) => { const R = { route, t: 0, heureDepart: 9, cars, evts: [], emit: (c, txt, type) => R.evts.push([c.id, txt, type]) }; cars.forEach((c, i) => { c.tDepart = i * 40; c.placer(R, 20, 0); }); while (R.t < max && !stop(R)) { for (const c of cars) c.step(R); collisions(R, cars); R.t += DT; } return R; };
const voiture = (id, setup, plan) => { const f = fiche(setup); return new Car({ id, nom: 'v' + id, f, setup, plan: plan ?? planConseille(route, f, setup, 'equilibre'), rand: rng(id + 3) }); };

test('le parcours est reproductible, avance toujours et reste une route étroite', () => {
  const b = buildRoute(7); assert.deepEqual([...b.X.slice(5e4, 5e4 + 9)], [...route.X.slice(5e4, 5e4 + 9)]);
  for (let i = 1; i < route.N; i++) assert.ok(route.X[i] > route.X[i - 1]);
  assert.ok(Math.max(...route.HW.subarray(0, 1e5)) < 7, 'aucune zone ouverte');
  assert.ok(new Set(route.sections.map((s) => s.b)).size >= BIOMES.length - 1, 'multibiome');
  let pente = 0, kap = 0; for (let i = 0; i < route.N; i++) { pente = Math.max(pente, Math.abs(route.GR[i])); kap = Math.max(kap, Math.abs(route.K[i])); }
  assert.ok(pente < 0.2, `pente ${pente}`); assert.ok(kap < 0.11, `courbure ${kap}`);
});

test('budget : équipement par défaut et bots dans les clous', () => {
  assert.ok(coutSetup(SETUP_DEFAUT) <= BUDGET); for (let i = 0; i < 10; i++) assert.ok(coutSetup(setupBot(i, rng(i))) <= BUDGET);
  const s = nettoyerSetup({ vehicule: '__proto__', secours: 99, stock: { sable: -5, mixte: 'x' } }); assert.equal(s.vehicule, 'atlas'); assert.equal(s.secours, 3); assert.equal(s.stock.sable, 0);
});

test('une voiture seule reste sur le chemin et roule à une vitesse crédible', () => {
  const c = voiture(0, SETUP_DEFAUT); let hors = 0, n = 0; const R = rouler([c], () => { if (++n % 50 === 0 && Math.abs(c.d) > route.HW[c.i] + 0.5) hors++; return c.s > 40e3; });
  const v = (c.s / (R.t - c.tArret)) * 3.6; assert.ok(v > 45 && v < 135, `moyenne ${v}`); assert.ok(hors / (n / 50) < 0.03, `hors chemin ${hors}`);
});

test('l’estimation est proche de la course réelle', () => {
  const plan = planConseille(route, fiche(SETUP_DEFAUT), SETUP_DEFAUT, 'equilibre'), c = voiture(1, SETUP_DEFAUT, plan); rouler([c], () => c.passages.length >= 1);
  const e = estimer(route, c.f, SETUP_DEFAUT, plan, { vraieMeteo: true }).secteurs[0].tFin; assert.ok(Math.abs(c.passages[0] / e - 1) < 0.15, `${c.passages[0]} contre ${e}`);
});

test('une voiture plus rapide finit par doubler une plus lente, sans la traverser', () => {
  const lent = voiture(0, SETUP_DEFAUT, M.planDefaut(route, 0)), vite = voiture(1, SETUP_DEFAUT, M.planDefaut(route, 4)); let chevauche = 0;
  rouler([lent, vite], () => { if (lent.etat === 'course' && vite.etat === 'course' && Math.abs(lent.s - vite.s) < 3 && Math.abs(lent.d - vite.d) < 1.2) chevauche += DT; return vite.s > lent.s + 100 && vite.s > 5e3; }, 5400);
  assert.ok(vite.s > lent.s + 90, 'dépassement effectué'); assert.ok(chevauche < 0.5, `chevauchement ${chevauche}s`);
});

test('l’allure a un prix : plus vite, mais plus d’usure', () => {
  const f = fiche(SETUP_DEFAUT), P = (al) => { const p = M.planDefaut(route, al); p.bivouacs.forEach((b) => (b.arret = 'oui')); return estimer(route, f, SETUP_DEFAUT, p); }, a = P(1), b = P(3);
  assert.ok(b.secteurs[0].tFin < a.secteurs[0].tFin); assert.ok(b.secteurs[0].apres.usure > a.secteurs[0].apres.usure); assert.ok(b.secteurs[0].apres.fatigue / b.secteurs[0].tFin > a.secteurs[0].apres.fatigue / a.secteurs[0].tFin);
});

test('au bivouac, le repos et les réparations se font en parallèle', () => {
  const f = fiche(SETUP_DEFAUT), e = M.etatInitial(f, SETUP_DEFAUT); e.dmg.moteur = 0.6; const cible = { moteur: 0.1 }, base = { litres: 0, pneu: -1, repos: 0 };
  const rep = M.dureeArret(f, e, { ...base, cible }).total, les2 = M.dureeArret(f, e, { ...base, cible, repos: 10 }).total; assert.equal(rep, les2);
});

test('course serveur : inscription, départ avec 10 bots, consignes, classement et instantané', () => {
  const r = new Race({ seed: 5, longueurKm: 1650 }); assert.match(r.inscrire('Ana', { setup: { ...SETUP_DEFAUT, stock: { sable: 12, mixte: 12, dur: 12, boue: 12 } } }), /Budget/);
  assert.equal(r.inscrire('Ana', { setup: SETUP_DEFAUT, plan: null, couleur: 'x', equipe: 'Team Ana' }), null); r.lancer(18); assert.equal(r.cars.length, 11); assert.match(r.inscrire('Bob', {}), /closes/);
  while (r.t < 700) { r.dette = 5; r.avancer(0); } assert.ok(r.cars.every((c) => c.s > 100));
  assert.equal(r.ordreJoueur('Ana', { type: 'allure', al: 4 }), null); assert.equal(r.detail('Ana').al, 4); assert.ok(r.ordreJoueur('Bob', { type: 'allure', al: 1 }));
  const cl = r.classement(); assert.equal(cl[0].ecart, 0); for (let i = 1; i < cl.length; i++) assert.ok(cl[i].ecart >= cl[i - 1].ecart); assert.equal(r.instantane().length, 10 + 11 * 21);
  assert.equal(r.detail('Bob'), null);
});

test('une course courte va jusqu’à l’arrivée et désigne un vainqueur', () => {
  const evts = [], r = new Race({ seed: 11, longueurKm: 60, onEvent: (e) => evts.push(e) }); r.inscrire('Ana', { setup: SETUP_DEFAUT }); r.lancer(21);
  for (let k = 0; r.phase === 'course' && r.t < 4 * 3600; k++) { r.dette = 60; r.avancer(0); }
  assert.equal(r.phase, 'fin'); const cl = r.classement(), t = cl.map((x) => x.car.tFin); assert.deepEqual(t, [...t].sort((a, b) => a - b)); assert.equal(cl[0].ecart, 0); assert.ok(evts.some((e) => /remporte/.test(e.txt)));
  JSON.stringify([r.meta(), r.live(), r.detail('Ana')]);
});
