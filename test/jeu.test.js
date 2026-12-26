import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoute, racingLine, BIOMES, STEP, LIGNE_DEPART, reliefDanger, rugosite, creux } from '../shared/route.js';
import { Car, collisions, DT } from '../shared/car.js';
import { equipeBot, setupBot } from '../shared/bots.js';
import { fiche, SETUP_DEFAUT, coutSetup, nettoyerSetup, BUDGET } from '../shared/catalog.js';
import { estimer, planConseille } from '../shared/estimate.js';
import * as M from '../shared/model.js';
import { rng } from '../shared/rng.js';
import { AVARIES, COURSE, DEPARTS } from '../shared/regles.js';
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
  const v = (c.s / (R.t - c.tArret)) * 3.6; assert.ok(v > 45 && v < 150, `moyenne ${v}`); assert.ok(hors / (n / 50) < 0.03, `hors chemin ${hors}`);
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
  const cl = r.classement(); assert.equal(cl[0].ecart, 0); for (let i = 1; i < cl.length; i++) assert.ok(cl[i].ecart >= cl[i - 1].ecart); assert.equal(r.instantane().length, 10 + 11 * COURSE.octets);
  assert.equal(r.detail('Bob'), null);
});

test('une course courte va jusqu’à l’arrivée et désigne un vainqueur', () => {
  const evts = [], r = new Race({ seed: 11, longueurKm: 60, onEvent: (e) => evts.push(e) }); r.inscrire('Ana', { setup: SETUP_DEFAUT }); r.lancer(21);
  for (let k = 0; r.phase === 'course' && r.t < 4 * 3600; k++) { r.dette = 60; r.avancer(0); }
  assert.equal(r.phase, 'fin'); const cl = r.classement(), t = cl.map((x) => x.car.tFin); assert.deepEqual(t, [...t].sort((a, b) => a - b)); assert.equal(cl[0].ecart, 0); assert.ok(evts.some((e) => /remporte/.test(e.txt)));
  JSON.stringify([r.meta(), r.live(), r.detail('Ana')]);
});

test('conduite : glisse maîtrisée sur sol meuble, sans tête-à-queue, sortie de route ni lenteur en virage', () => {
  let glisses = 0;
  for (const [g, b] of [[2, 4], [3, 0], [3, 2]]) {
    const r = racingLine(buildRoute(g)), x = rng(g + 9); let q; for (let i = 0; i <= b; i++) q = equipeBot(r, i, x);
    const c = new Car({ id: b, nom: 'b', ...q, rand: rng(g * 100 + b) }), R = { route: r, t: 0, heureDepart: 11, cars: [c], emit() {} }; c.placer(R, 20, 0); c.prochAv = 1e9; let n = 0, lent = 0, travers = 0, hors = 0, virage = 0, meuble = 0, glisse = 0, droites = 0, allers = 0, sens = 0, ext = 0;
    for (let k = 0; c.s < 40e3 && R.t < 5000; k++) {
      c.step(R); R.t += DT;
      if (sens * (c.delta - ext) > 0) ext = c.delta; else if (Math.abs(c.delta - ext) > 0.009) { allers++; sens = Math.sign(c.delta - ext); ext = c.delta; } // le volant change de sens de plus d'un demi-degré
      if (k % 5 || c.etat !== 'course' || c.stop || c.e.creve || R.t < c.aide + 10) continue; n++;
      if (Math.abs(Math.atan2(c.vy, Math.max(c.vx, 3))) > 0.5) travers++; // près de 30° : la voiture est perdue
      if (Math.abs(r.K[c.i]) > 0.01 && [0, 1, 3].includes(r.SF[c.i])) { meuble++; if (Math.abs(c.vy / Math.max(c.vx, 3)) > 0.09) glisse++; }
      if (Math.abs(c.d) > r.HW[c.i]) hors++;
      if (Math.abs(r.KL[c.i]) > 0.008) { virage++; if (c.delta * Math.sign(r.KL[c.i]) < 0.009) droites++; if (c.gaz < 0.9 && c.vx < 0.65 * M.vLimite(c.f, c.e, c.allure(R), c.e.pr, r.RO[c.i], r.KV[c.i], r.SF[c.i], r.KL[c.i], c.c)) lent++; }
    }
    assert.ok(droites / virage < 0.15, `roues avant non engagées en virage : ${droites / virage}`); assert.ok(allers / R.t < 2.5, `volant nerveux : ${allers / R.t} inversions/s`);
    assert.ok(c.s >= 40e3); assert.ok(travers / n < 0.001, `travers ${travers / n}`); glisses += glisse / meuble / 3; assert.ok(glisse / meuble > 0.15, `trop rigide sur sol meuble : ${glisse / meuble}`); assert.ok(hors / n < 0.005, `hors chemin ${hors / n}`); assert.ok(lent / virage < 0.03, `lenteur ${lent / virage}`);
  }
  assert.ok(glisses > 0.3, `trop rigide en moyenne sur sol meuble : ${glisses}`); // le caractère du parcours fait varier la part de glisse
});

test('trajectoire idéale : extérieur, corde, extérieur, et moins courbée que le chemin', () => {
  const r = racingLine(buildRoute(5)); let e = 0, m = 0, x = 0, n = 0, k0 = 0, k1 = 0; for (let i = 1; i < r.N - 1; i++) { k0 += r.K[i] ** 2; k1 += r.KL[i] ** 2; assert.ok(Math.abs(r.LINE[i]) <= r.HW[i]); }
  for (const v of r.virages) if (v.ang > 0.5 && v.r < 120) { const q = (s) => { const i = Math.min(r.N - 1, Math.round(s / STEP)); return (-v.dir * r.LINE[i]) / r.HW[i]; }; n++; e += q(v.s - 15); m += q(v.s + v.len / 2); x += q(v.s + v.len + 15); }
  assert.ok(e / n > 0.25 && x / n > 0.25, `entrée ${e / n}, sortie ${x / n}`); assert.ok(m / n < -0.4, `corde ${m / n}`); assert.ok(k1 < 0.8 * k0);
});

test('dangers : la trajectoire contourne ceux qui laissent un passage, et le relief reste dans leur emprise', () => {
  const r = racingLine(buildRoute(5)); let vus = 0;
  for (const g of r.dangers) { for (let u = 0; u <= g.len; u += 2.5) for (const d of [-9, 9]) assert.equal(g.w ? reliefDanger(g, u, d) : 0, 0); if (!g.w) continue; vus++; const i = Math.round((g.s + g.len / 2) / STEP); assert.ok(Math.abs(r.LINE[i] - g.c) > g.w / 2 + 0.75, `${g.type} km ${g.s / 1000}`); assert.equal(rugosite(r, i, r.LINE[i]), r.RB[i]); }
  assert.ok(vus > 20);
});

test('au départ, les voitures font la queue sans se chevaucher et partent de la ligne', () => {
  for (const joueurs of [1, 20]) {
    const r = new Race({ seed: 5, longueurKm: 60 }); for (let i = 0; i < joueurs; i++) r.inscrire('J' + i, { setup: SETUP_DEFAUT }); r.lancer(12); const parti = new Set();
    while (r.cars.some((c) => c.etat === 'attente')) {
      r.dette = 1; r.avancer(0); const f = r.cars.filter((c) => c.etat === 'attente').sort((a, b) => b.s - a.s);
      for (let i = 0; i < f.length; i++) { assert.ok(f[i].s >= 0 && f[i].s <= LIGNE_DEPART + 0.1); if (i) assert.ok(f[i - 1].s - f[i].s > 4.6, `écart ${f[i - 1].s - f[i].s}`); }
      for (const c of r.cars) if (c.etat !== 'attente' && !parti.has(c.id)) { parti.add(c.id); assert.ok(Math.abs(c.s - LIGNE_DEPART) < 25, `départ à ${c.s}`); }
    }
  }
});

test('même route sur toutes les machines : aucun calcul dépendant du moteur JavaScript, empreinte connue', async () => {
  const { readFileSync } = await import('node:fs'), { empreinte } = await import('../shared/route.js'), E = await import('../shared/exact.js');
  for (const f of ['route.js', 'rng.js', 'exact.js']) {
    const code = readFileSync(new URL('../shared/' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*/g, '');
    assert.ok(!/Math\.(?!abs|ceil|floor|round|sign|sqrt|min|max|imul|PI\b)\w+|\*\*|=> *\w+\(\) *- *0?\.5/.test(code), `${f} : calcul différent d'un navigateur à l'autre`);
  }
  for (let x = -30; x < 30; x += 0.37) { assert.ok(Math.abs(E.sin(x) - Math.sin(x)) < 1e-14 && Math.abs(E.cos(x) - Math.cos(x)) < 1e-14); assert.ok(Math.abs(E.exp(x) / Math.exp(x) - 1) < 1e-13); if (x > 0) assert.ok(Math.abs(E.pow(x, 1.7) / x ** 1.7 - 1) < 1e-13); }
  assert.equal(empreinte(racingLine(buildRoute(1, 100))), 2751965358); // à mettre à jour quand la génération du parcours change
});

test('wiki : aucun chiffre écrit à la main, tout le contenu du jeu y est, et il suit les règles', async () => {
  const { readFileSync } = await import('node:fs'), W = await import('../shared/wiki.js'), C = await import('../shared/catalog.js'), RT = await import('../shared/route.js'), X = await import('../shared/regles.js');
  // Textes du fichier, sans les expressions ${…} : ni chiffre, ni nombre en toutes lettres
  const src = readFileSync(new URL('../shared/wiki.js', import.meta.url), 'utf8'), textes = [];
  (function lire(i, fin) {
    for (; i < src.length && src[i] !== fin; i++) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { while (src[i] !== '\n') i++; } else if (c === '/' && src[i + 1] === '*') i = src.indexOf('*/', i) + 1;
      else if (c === '/' && src[i - 1] === '(') { while (src[++i] !== '/') if (src[i] === '\\') i++; }
      else if (c === '{') i = lire(i + 1, '}');
      else if (c === "'" || c === '`') { let t = ''; for (i++; src[i] !== c; i++) { if (src[i] === '\\') { i += src[i + 1] === 'u' ? 5 : 1; } else if (c === '`' && src[i] === '$' && src[i + 1] === '{') i = lire(i + 2, '}'); else t += src[i]; } textes.push(t); }
    }
    return i;
  })(0);
  assert.ok(textes.length > 300, 'lecture des textes');
  for (const t of textes.filter((t) => !t.startsWith('./'))) assert.ok(!/\d|\b(trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quinze|vingt|trente|quarante|cinquante|soixante|cent)\b/i.test(t), `chiffre en dur dans le wiki : « ${t} »`);
  const P = W.pages({ route }), tout = P.map(W.texte).join(' '), ids = P.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length); for (const p of P) for (const v of p.voir) assert.ok(ids.includes(v), `lien ${v}`);
  assert.ok(!/undefined|NaN|Infinity|null/.test(tout), tout.match(/.{40}(undefined|NaN|Infinity|null).{20}/)?.[0]);
  for (const x of [...C.VEHICULES, ...C.PNEUS, ...C.CLES_OPTIONS.flatMap((k) => [C.OPTIONS[k], ...C.OPTIONS[k].choix]), ...RT.SURFACES, ...RT.BIOMES, ...M.ALLURES, ...M.PRESSIONS, ...M.ORGANES]) assert.ok(tout.includes(x.nom), `${x.nom} manque au wiki`);
  for (const [n, F] of Object.entries(RT.FORMES)) assert.ok(tout.includes(n) && W.FORME_CONSEIL[F.f], n); for (const c of X.CAUSES.slice(1)) assert.ok(W.CAUSE_CONSEIL[c], c);
  const { TEMPS } = await import('../shared/weather.js'), { ECHELLES } = await import('../shared/echelles.js'); for (const x of TEMPS) assert.ok(tout.includes(x.nom) && W.METEO_CONSEIL[x.id], x.id); for (const E of Object.values(ECHELLES)) for (const [, m] of E.crans) assert.ok(tout.includes(m), m);
  // Changer une règle change le wiki
  const lire = (id) => W.texte(W.pages({ route }).find((p) => p.id === id)), essai = (o, k, v, id, attendu) => { const a = o[k]; o[k] = v; try { assert.match(lire(id), attendu); } finally { o[k] = a; } };
  essai(C.VEHICULES[0], 'cout', 777, 'voitures', /777 k€/); essai(X.INCIDENTS.panne, 'base', 7260, 'incidents', /2 h 01/); essai(X.COURSE, 'ecartDepart', 77, 'deroulement', /toutes les 77 secondes/); essai(C.OPTIONS.moteur.choix[2], 'kw', 1.33, 'equipement', /puissance \+33 %/); essai(X.METEO, 'derive', 77, 'meteo', /environ 77 km\/h/); essai(M.PRESSIONS[0], 'vmax', 20, 'pneus', /72 km\/h/);
});

test('plusieurs voitures qui s’arrêtent au même endroit trouvent chacune une place et repartent', () => {
  const cars = [0, 1, 2].map((i) => voiture(i, SETUP_DEFAUT)), faits = new Set();
  const R = rouler(cars, () => { for (const c of cars) if (!faits.has(c) && c.s > 700) { faits.add(c); c.demande = 'repos'; } return cars.every((c) => c.s > 3000); }, 2400);
  assert.equal(R.evts.filter((e) => /pause/.test(e[1])).length, 3); assert.ok(cars.every((c) => c.s > 3000), 'toutes reparties'); assert.ok(R.evts.filter((e) => /planté/.test(e[1])).length === 0, 'aucune plantée');
});

/** Une voiture seule, conditions imposées. doute : le pilote peut se tromper ou non. */
function couche({ al = 2, doute = true, e = {}, c = {}, km = 45 }) {
  let talus = 0, travers = 0, t = 0;
  for (const g of [2, 3]) {
    const r = racingLine(buildRoute(g)), f = fiche(SETUP_DEFAUT), plan = M.planDefaut(r, al); plan.bivouacs.forEach((b) => { b.arret = 'non'; });
    const v = new Car({ id: g, nom: 'v', f, setup: SETUP_DEFAUT, plan, rand: rng(g + 40) }), R = { route: r, t: 0, heureDepart: 11, cars: [v], emit() {} }, s0 = 400e3; v.placer(R, s0, 0); v.navI = 1e9; v.prochCrev = 1e9; v.prochAv = 1e9; v.bivVu = 99;
    const cond = v.conditions.bind(v), choc = v.choc.bind(v); v.choc = (a, q, genre) => { if (genre === 'sortie') talus++; choc(a, q, genre); };
    v.conditions = (a) => { cond(a); Object.assign(v.c, { hum: 0, pluie: 0, nuit: 0, temp: 20, voile: 0, sable: 0 }, c); v.doute = doute ? M.incertitude(f, v.e, v.c) : 0; if (!doute) v.errD = 0; };
    while (v.s < s0 + km * 1000 && R.t < 9000) { v.e.fuel = 200; v.e.usure = e.usure ?? 0; v.e.fatigue = e.fatigue ?? 0; for (const k in v.e.dmg) v.e.dmg[k] = e.dmg ?? 0; v.step(R); R.t += DT; if (v.vx > 4 && Math.abs(v.vy / v.vx) > 0.7) travers++; }
    assert.ok(v.s >= s0 + km * 1000, 'va au bout'); t += R.t;
  }
  return { talus, travers, t };
}
const DUR = { e: { fatigue: 0.85, usure: 0.85, dmg: 0.5 }, c: { hum: 1, pluie: 1, nuit: 1 } };
test('cœur du pilote : sans erreur de jugement, aucune sortie de route, même quand tout se cumule', () => {
  for (const x of [{}, { al: 4 }, DUR]) { const r = couche({ ...x, doute: false }); assert.equal(r.talus, 0, JSON.stringify(x)); assert.equal(r.travers, 0, JSON.stringify(x)); }
});
test('couche des erreurs : chaque condition augmente le risque, et tout se cumule en piste', () => {
  const f = fiche(SETUP_DEFAUT), e0 = M.etatInitial(f, SETUP_DEFAUT), calme = { hum: 0, nuit: 0 }, p = (e = {}, c = {}, al = 2, dens = 0) => M.risqueSortie(f, { ...e0, ...e }, al, { ...calme, ...c }, dens), base = p();
  for (const [n, q] of Object.entries({ fatigue: p({ fatigue: 0.8 }), nuit: p({}, { nuit: 1 }), pluie: p({}, { hum: 1 }), brouillard: p({}, { voile: 1 }), poussiere: p({}, {}, 2, 0.8), pneus: p({ usure: 0.9 }), degats: p({ dmg: { ...e0.dmg, chassis: 0.6, suspension: 0.6 } }) })) assert.ok(q > base * 1.2, `${n} : ${q} contre ${base}`);
  for (let a = 1; a < 5; a++) assert.ok(p({}, {}, a) > p({}, {}, a - 1));
  const calmeP = couche({}), durP = couche({ ...DUR, al: 3, km: 90 }); assert.ok(calmeP.talus <= 1, `calme ${calmeP.talus}`); assert.ok(durP.talus >= 3, `dur ${durP.talus}`);
});
test('risque et récompense : Maximum ne se tient pas toute la course, le repos est utile, les plans conseillés ne sont pas pires', () => {
  const f = fiche(SETUP_DEFAUT), o = { heureDepart: 18, vraieMeteo: true }, h = (plan) => estimer(route, f, SETUP_DEFAUT, plan, o), t = [0, 1, 2, 3, 4].map((a) => h(M.planDefaut(route, a)));
  assert.ok(t[2].total < t[0].total && t[2].total < t[4].total); assert.ok(Math.abs(t[3].total / t[2].total - 1) < 0.03); for (let a = 1; a < 5; a++) assert.ok(t[a].sorties > t[a - 1].sorties);
  const eq = h(planConseille(route, f, SETUP_DEFAUT, 'equilibre', o)); assert.ok(eq.total < Math.min(t[2].total, t[3].total) * 1.01);
});
test('voiture de travers : elle manœuvre et repart sans être replacée', () => {
  for (const [cap, d] of [[Math.PI, 1], [1.6, -3], [-2.2, 4]]) { const c = voiture(1, SETUP_DEFAUT); let mis = false; const R = rouler([c], (r) => { if (!mis && c.s > 600) { mis = true; c.placer(r, c.s, d); c.psi += cap; } return c.s > 1200; }, 400); assert.ok(c.s > 1200, `cap ${cap} : bloquée à ${c.s}`); assert.ok(!R.nbSecours); }
});

test('côte de sable sans motricité : la voiture finit toujours par passer', () => {
  const r = racingLine(buildRoute(6)), s = { ...SETUP_DEFAUT, vehicule: 'sirocco', moteur: 'fiable', protection: 'blindee', pneuDepart: 'dur' }, f = fiche(s), c = new Car({ id: 1, nom: 'v', f, setup: s, plan: M.planDefaut(r), rand: rng(4) }), R = { route: r, t: 0, heureDepart: 14, cars: [c], emit() {} };
  c.placer(R, 340200, 0); c.navI = c.bivVu = 1e9; c.prochAv = 1e9; c.e.usure = 0.6; while (c.s < 342000 && R.t < 1500) { c.step(R); R.t += DT; } assert.ok(c.s >= 342000, `bloquée à ${c.s}`);
});

test('pression : la changer arrête la voiture, sauf pendant un autre arrêt, et l’estimation le sait', () => {
  const plan = M.planDefaut(route), S = route.secteurs, essai = (genre) => { const c = voiture(1, SETUP_DEFAUT, structuredClone(plan)); let n = 0; const R = rouler([c], () => { if (!n && c.s > 1500) { n = 1; c.plan.secteurs[0].pr = 2; if (genre) c.demande = genre; } return c.s > 4000; }, 3000); return { c, arrets: R.evts.filter((e) => /pneus$/.test(e[1])).length }; };
  const a = essai(null); assert.equal(a.c.e.pr, 2); assert.equal(a.arrets, 1); const b = essai('repos'); assert.equal(b.c.e.pr, 2); assert.equal(b.arrets, 0);
  const f = fiche(SETUP_DEFAUT), e = (p) => estimer(route, f, SETUP_DEFAUT, p); assert.equal(e(plan).pressions, 0); const p = structuredClone(plan); p.secteurs[1].pr = 2; assert.deepEqual(e(p).reglages, [1, 2]); const q = structuredClone(plan); for (const i of [3, 4, 5]) q.secteurs[i].pr = 2; q.bivouacs[0].arret = q.bivouacs[1].arret = 'oui'; assert.equal(e(q).pressions, 0);
});
test('réparer : le bouton ne règle pas une avarie plus vite que la réponse au dilemme, et l’allure donnée à la main suit la consigne météo', () => {
  const f = fiche(SETUP_DEFAUT); assert.ok(M.dureeIncident('mecanique', f, { avarie: true }) > M.dureeIncident('avarie', f)); const p = M.planDefaut(route); p.regles.meteo = 1; assert.equal(M.allureTenue(p, 0, { hum: 1 }, 4), 3); assert.equal(M.allureTenue(p, 0, { hum: 0 }, 4), 4);
  const g = fiche({ ...SETUP_DEFAUT, phares: 'laser' }), h = fiche(SETUP_DEFAUT), e = M.etatInitial(f, SETUP_DEFAUT), part = (x, nuit) => M.conditions(x, e, { hum: 0, nuit }, 0.6).poussiere; assert.ok(part(g, 1) > part(h, 1) && part(g, 0) === part(h, 0));
});

test('terrain vivant : ouvrir balaie le sec, suivre creuse le mouillé, les gués montent, le vent et l’altitude comptent', () => {
  const f = fiche(SETUP_DEFAUT), e = M.etatInitial(f, SETUP_DEFAUT), mu = (si, hum, passees) => M.adherence(f, e, si, 1, { hum, passees });
  assert.ok(mu(1, 0, 0) < mu(1, 0, 10)); assert.equal(mu(1, 0, 10), mu(1, 0)); assert.ok(creux(3, { hum: 1, passees: 10 }) > 2 * creux(3, { hum: 0, passees: 10 })); assert.equal(creux(2, { hum: 1, passees: 10 }), 0); assert.equal(creux(3, { hum: 1, passees: 0 }), 0);
  const i = Math.round(route.dangers.find((d) => d.forme === 'gue').s / STEP); assert.ok(rugosite(route, i, 0, { hum: 0, crue: 1 }) > rugosite(route, i, 0) + 0.3); assert.ok(Math.abs(rugosite(route, i, 0, { hum: 0, crue: 0 }) - route.RO[i]) < 1e-6);
  const c = { vent: 1, dir: 0 }; assert.ok(M.trainee(f, 40, M.ventFace(c, Math.PI)) > M.trainee(f, 40) && M.trainee(f, 40, M.ventFace(c, 0)) < M.trainee(f, 40)); const cv = (moteur) => { const g = fiche({ ...SETUP_DEFAUT, moteur }); return M.puissance(g, e, { alt: 2400 }) / M.puissance(g, e); }; assert.ok(cv('fiable') > cv('standard') && cv('standard') > cv('course'));
  // Départ : le souhait est respecté, le hasard ne tranche qu'entre souhaits égaux
  for (let g = 1; g < 4; g++) { const r = new Race({ seed: g, longueurKm: 100 }); r.lancer(12); const L = r.cars.map((x) => Object.keys(DEPARTS).indexOf(x.plan.depart)); assert.deepEqual(L, [...L].sort()); } assert.equal(M.nettoyerPlan(route, { depart: 'triche' }).depart, 'milieu');
});

test('noms de lieux : uniques, et sans effet sur le tracé', async () => {
  const L = await import('../shared/lieux.js'); for (const b of BIOMES) assert.ok(L.SITES[b.id]?.length, b.id);
  for (let g = 1; g <= 12; g++) { const r = buildRoute(g, 300), noms = [r.depart, r.arrivee, ...r.bivouacs.map((b) => b.nom), ...r.secteurs.map((q) => q.nom)]; assert.ok(noms.every((n) => n && !/undefined/.test(n))); assert.equal(new Set(noms).size, noms.length, `graine ${g}`); }
});
test('classement en piste : écart réel avec la voiture de devant, sans compenser les départs', () => {
  const r = new Race({ seed: 7, longueurKm: 200, onEvent() {}, onPhase() {} }), c = (id, s, tDepart, chrono, tFin = null, etat = 'course') => ({ id, s, tDepart, chrono, tFin, etat });
  r.t = 1000; r.cars = [c(0, 2500, 100, [0, 400, 800]), c(1, 3000, 0, [0, 300, 600, 1000]), c(2, 0, 2000, [], null, 'attente')];
  const p = r.piste(); assert.deepEqual([p.get(1).rang, p.get(0).rang, p.get(2).rang], [0, 1, 2]);
  assert.equal(p.get(1).delta, 0); assert.ok(Math.abs(p.get(0).delta - 200) < 1e-9, `${p.get(0).delta}`); assert.equal(p.get(2).delta, null); // la voiture 1 est passée au km 2,5 à t = 800
  const k = r.classement().find((x) => x.car.id === 0); assert.ok(Math.abs(k.d - 100) < 1e-9, `chrono ${k.d}`); // 900 s de course contre 800
});

test('météo : même temps pour tous, valeurs bornées, prévision qui se précise en approchant, temps variés', async () => {
  const W = await import('../shared/weather.js'), vus = new Set(); let loin = 0, pres = 0, n = 0;
  for (const g of [1, 2, 3]) {
    const r = buildRoute(g);
    for (let i = 0; i < 1200; i++) {
      const s = (i / 1200) * r.total, h = 18 + (i / 1200) * 22, m = W.meteo(r, s, h); vus.add(W.temps(m).id); assert.deepEqual(W.meteo(r, s, h), m);
      for (const k of ['pluie', 'humide', 'nuages', 'vent', 'brume', 'sable', 'voile', 'nuit']) assert.ok(m[k] >= 0 && m[k] <= 1, `${k} ${m[k]}`); assert.ok(m.humide >= m.pluie);
      const vrai = m.humide > 0.35 ? 1 : 0, err = (now) => (W.prevision(r, s, h, now).risquePluie - vrai) ** 2; loin += err(h - 20); pres += err(h - 1); n++;
    }
  }
  assert.ok(pres < loin * 0.6, `erreur proche ${pres / n}, lointaine ${loin / n}`); for (const id of ['pluie', 'orage', 'brouillard', 'tempete', 'clair']) assert.ok(vus.has(id), id);
});
test('consignes météo : le pilote lève le pied tout seul, et le pari change les pneus montés', () => {
  const f = fiche(SETUP_DEFAUT), p = M.planDefaut(route, 3), mauvais = { hum: 1, voile: 0 }, beau = { hum: 0, voile: 0 }; assert.equal(M.allureTenue(p, 0, mauvais), 3); p.regles.meteo = 2; assert.equal(M.allureTenue(p, 0, mauvais), 1); assert.equal(M.allureTenue(p, 0, { hum: 0, voile: 1 }), 1); assert.equal(M.allureTenue(p, 0, beau), 3);
  const e = { ...M.etatInitial(f, SETUP_DEFAUT), usure: 0.9, stock: [1, 1, 1, 1] }, terre = { ...route, secteurs: route.secteurs.map((q) => ({ ...q, surf: [0, 0, 0, 0, 1, 0] })) }, pneu = (pari, hum) => M.decisionBivouac(terre, { ...p, regles: { ...p.regles, pari } }, f, e, 2, hum).pneu;
  assert.equal(pneu('prevision', 1), 3); assert.equal(pneu('pluie', 0), 3); assert.notEqual(pneu('sec', 1), 3);
  const q = M.nettoyerPlan(route, { regles: { meteo: 9, pari: 'x' } }).regles; assert.equal(q.meteo, 2); assert.equal(q.pari, 'prevision');
});
test('lecture du plan : elle voit les dangers, explique l’enjeu, et ne donne jamais la solution', async () => {
  const K = await import('../shared/conseils.js'), W = await import('../shared/weather.js'), o = { heureDepart: 18 }, ev = (s, p) => estimer(route, fiche(s), s, p, o);
  const lire = (setup, plan) => { const est = ev(setup, plan), meteo = route.secteurs.map((q) => W.prevision(route, (q.s0 + q.s1) / 2, 18 + est.secteurs[q.i].tDeb / 3600, 18)); return K.lecture({ route, f: fiche(setup), setup, plan, est, meteo }); };
  const nul = M.planDefaut(route, 4); Object.assign(nul.regles, { pneus: 100, repos: 100, reparer: 100 }); const L = lire({ ...SETUP_DEFAUT, secours: 0, phares: 'serie' }, nul), ids = L.map((d) => d.id);
  for (const id of ['vite', 'fatigue', 'secours', 'phares']) assert.ok(ids.includes(id), `${id} manque : ${ids}`); assert.ok(L.some((d) => d.gravite === 3));
  const W2 = await import('../shared/wiki.js'), pages = W2.pages({ route }).map((p) => p.id);
  for (const d of [...L, ...lire(SETUP_DEFAUT, M.planDefaut(route, 2))]) { assert.ok(d.constat && d.enjeu && pages.includes(d.wiki), d.id); assert.deepEqual(Object.keys(d).sort(), ['constat', 'enjeu', 'gravite', 'id', 'secteurs', 'titre', 'wiki']); assert.ok(!/\b(il faut|mieux vaut|prends|choisis|monte des|solution|meilleur choix)\b/i.test(d.constat + d.enjeu), d.enjeu); }
  assert.ok(K.comparer(ev(SETUP_DEFAUT, nul), ev(SETUP_DEFAUT, M.planDefaut(route, 2))).risque < 0);
});
test('caractère : chaque type de course existe, garde plusieurs régions et change le terrain', async () => {
  const { CARACTERES } = await import('../shared/route.js'), vus = new Map(); for (let g = 1; g < 40 && vus.size < CARACTERES.length; g++) { const id = buildRoute(g, 60).caractere.id; if (!vus.has(id)) vus.set(id, buildRoute(g)); }
  assert.equal(vus.size, CARACTERES.length); const sol = (id, i) => vus.get(id).secteurs.reduce((t, q) => t + q.surf[i], 0) / 24;
  for (const [id, r] of vus) assert.ok(new Set(r.sections.map((s) => s.b)).size >= BIOMES.length - 1, id); assert.ok(sol('desert', 0) > 2 * sol('boue', 0) && sol('boue', 3) > 2 * sol('desert', 3) && sol('pierre', 2) > 2 * sol('desert', 2));
});
test('matériel : chaque option forte a un défaut, et le budget ne permet pas de tout prendre', async () => {
  const C = await import('../shared/catalog.js'), mieux = { kw: 1, travel: 1, grip: 1, robust: 1, res: 1, rep: 1, nuit: 1, usure: -1, conso: -1, kg: -1, brume: -1, cout: -1 }; let max = 0;
  for (const k of C.CLES_OPTIONS) { const L = C.OPTIONS[k].choix; for (const a of L) for (const b of L) if (a !== b) assert.ok(Object.entries(mieux).some(([q, s]) => ((a[q] ?? 0) - (b[q] ?? 0)) * s < 0), `${a.nom} vaut toujours mieux que ${b.nom}`); max += Math.max(...L.map((o) => o.cout)); }
  assert.ok(max + Math.min(...C.VEHICULES.map((v) => v.cout)) + 16 + 70 > BUDGET);
});
test('dilemmes : une avarie se pose au joueur, la consigne décide sans lui, chaque choix a son effet, la gravité reste cachée', async () => {
  const D = await import('../shared/dilemmes.js'), X = await import('../shared/regles.js'), essai = (choix, avis = 1) => {
    const r = new Race({ seed: 5, longueurKm: 200 }); r.inscrire('Ana', { setup: SETUP_DEFAUT, plan: { regles: { avarie: choix === 'auto' ? 'equipage' : 'risquer' } } }); r.lancer(12); const c = r.cars.find((x) => x.joueur === 'Ana'); r.cars = [c]; c.tDepart = 0; c.prochAv = 1e9;
    const av = (s) => { const fin = r.t + s; while (r.t < fin) { r.dette = 5; r.avancer(0); } }; av(60); c.e.avarie = { k: 0, pente: 0.2, avis }; c.demander(r, { genre: 'avarie' }); av(2); const d = r.detail('Ana'); assert.deepEqual(d.e.avarie, { k: 0, avis }); assert.equal(d.dilemmes[0].choix, null); assert.ok(c.allure(r) <= 1);
    const x = D.exposer(d.dilemmes[0], { route: r.route, f: c.f, e: d.e, s: d.s, plan: c.plan }); assert.deepEqual(x.options.map((q) => q.id).sort(), [...D.REPONSES.avarie].sort()); for (const q of x.options) assert.ok(q.pour && q.contre);
    if (choix !== 'auto') assert.equal(r.ordreJoueur('Ana', { type: 'choix', genre: 'avarie', choix }), null); else av(X.DILEMMES.delai.avarie + 5); return { r, c, av };
  };
  assert.equal(essai('auto', 2).c.dilemme('avarie')?.choix ?? 'reparer', 'reparer'); assert.equal(essai('auto', 0).c.dilemme('avarie').choix, 'risquer');
  const a = essai('reparer'); a.av(120); assert.equal(a.c.etat, 'arret'); assert.equal(a.c.op.genre, 'avarie'); a.av(1500); assert.equal(a.c.e.avarie, null); assert.equal(a.r.detail('Ana').dilemmes.length, 0);
  const b = essai('menager'), g = essai('risquer'), d0 = b.c.e.dmg.moteur, d1 = g.c.e.dmg.moteur; b.av(600); g.av(600); assert.ok(b.c.allure(b.r) <= 1 && g.c.allure(g.r) === 2); assert.ok(g.c.e.dmg.moteur - d1 > 1.8 * (b.c.e.dmg.moteur - d0));
  assert.ok(b.r.ordreJoueur('Ana', { type: 'choix', genre: 'avarie', choix: 'x' })); assert.ok(b.r.ordreJoueur('Ana', { type: 'choix', genre: 'poussiere', choix: 'suivre' }));
});
test('décisions : dilemmes lents annoncés tôt, ordre préparé, équipier malade, résumé au retour', async () => {
  const D = await import('../shared/dilemmes.js'), X = await import('../shared/regles.js'); let vus = 0;
  for (const g of [4, 5, 7]) { const r = racingLine(buildRoute(g, 900)); for (const genre of ['crue', 'ciel']) for (let s = 0; s < r.total; s += 60e3) { const d = D.guetter(r, s, 20 + s / 72e3, genre); if (!d) continue; vus++; assert.ok(d.limite - s > 25e3, `${genre} trop tard`); assert.ok(d.s0 > d.limite);
    const x = D.exposer(d, { route: r, s, plan: M.planDefaut(r) }); assert.deepEqual(x.options.map((o) => o.id).sort(), [...D.REPONSES[genre]].sort()); for (const o of x.options) assert.ok(o.pour && o.contre); assert.ok(D.REPONSES[genre].includes(D.parDefaut(d, M.planDefaut(r).regles))); } }
  assert.ok(vus > 3);
  assert.equal(D.ordrePrepare('contre', [{ la: true }], false), 'passer'); assert.equal(D.ordrePrepare('contre', [{ la: true }], true), 'plan'); assert.equal(D.ordrePrepare('imiter', [{ la: true }], false), 'arreter'); assert.equal(D.ordrePrepare('plan', [{ la: true }], false), 'plan'); assert.equal(D.ordrePrepare('contre', [], false), 'plan');
  const p = M.nettoyerPlan(route, { regles: { crue: 'foncer', ciel: 'zzz' }, bivouacs: [{ rival: 'contre' }, { rival: 'x' }] }); assert.equal(p.regles.crue, 'foncer'); assert.equal(p.regles.ciel, X.REGLES_DEFAUT.ciel); assert.equal(p.bivouacs[0].rival, 'contre'); assert.equal(p.bivouacs[1].rival, 'plan');
  let posees = 0; const r = new Race({ seed: 5, longueurKm: 200, onQuestion: () => posees++ }); r.inscrire('Ana', { setup: SETUP_DEFAUT }); r.lancer(12); const c = r.cars.find((x) => x.joueur === 'Ana'); r.cars = [c]; c.tDepart = 0; c.prochAv = 1e9; c.prochMal = 0;
  const av = (s) => { const fin = r.t + s; while (r.t < fin) { r.dette = 5; r.avancer(0); } }; r.presence('Ana', true); av(60); assert.ok(c.malade); assert.equal(posees, 1); assert.equal(r.detail('Ana').malade, undefined); assert.equal(r.presence('Ana', true), null);
  const al = c.allure(r); assert.equal(r.ordreJoueur('Ana', { type: 'choix', genre: 'malade', choix: 'menager' }), null); assert.equal(c.allure(r), al - 1); c.prochMal = 1e9; r.presence('Ana', false); av(X.RETOUR.absence + 60);
  const m = r.presence('Ana', true); assert.equal(m.t, 'retour'); assert.ok(m.apres.s > m.avant.s && m.lignes.some((l) => l.type === 'decision') === false); assert.equal(r.presence('Ana', true), null);
  c.malade.reste = 0.1; av(2); assert.equal(c.malade, null); assert.equal(c.dilemme('malade'), undefined);
});
test('alertes : seuls les services des navigateurs sont contactés', async () => {
  const { abonner, CLE_PUBLIQUE } = await import('../server/alertes.js'), a = (endpoint) => abonner('Ana', { endpoint, keys: { p256dh: 'abc', auth: 'def' } }); assert.ok(CLE_PUBLIQUE.length > 60);
  for (const u of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://192.168.1.1/x', 'https://fcm.googleapis.com.exemple.fr/x', 'https://fcm.googleapis.com:8443/x', 'x', null]) assert.ok(a(u), String(u)); assert.equal(a('https://fcm.googleapis.com/fcm/send/x'), null); assert.equal(a('https://web.push.apple.com/x'), null);
});
test('rivaux : ils réagissent au classement sans toucher aux joueurs, et un bivouac occupé fait attendre', async () => {
  const { animer } = await import('../shared/bots.js'), X = await import('../shared/regles.js'), r = new Race({ seed: 5, longueurKm: 300 }); r.inscrire('Ana', { setup: SETUP_DEFAUT }); r.lancer(12); r.t = 7200;
  r.cars.forEach((c, i) => { c.etat = 'course'; c.s = 60000 - i * 1200; c.chrono = Array.from({ length: 61 }, (_, k) => k * 60).slice(0, Math.floor(c.s / 1000) + 1); c.tDepart = 0; }); const ana = r.cars.find((c) => c.joueur), avant = JSON.stringify(ana.plan);
  for (let k = 0; k < 30; k++) { r.tAnime = 0; animer(r); r.t += 1800; } assert.equal(ana.ordre, null); assert.equal(JSON.stringify(ana.plan), avant); const dits = r.cars.flatMap((c) => c.journal.filter((j) => j.type === 'rival')); assert.ok(dits.length > 3); assert.ok(!ana.journal.some((j) => j.type === 'rival'));
  for (const c of r.cars) if (c.ordre) assert.ok(Math.abs(c.ordre.al - c.plan.secteurs[c.secteur(r)].al) <= 1);
  const b = r.route.bivouacs[0], [p, q] = r.cars; assert.equal(q.attenteBivouac(r, b), 0); for (let n = 0; n < X.SERVICE.postes; n++) Object.assign(r.cars[2 + n], { etat: 'arret', op: { genre: 'bivouac', b: b.i, finService: r.t + 500 } }); assert.equal(Math.round(p.attenteBivouac(r, b)), 500);
  const f = fiche(SETUP_DEFAUT), e = M.etatInitial(f, SETUP_DEFAUT), op = { litres: 0, pneu: 1, repos: 0, cible: {} }, d = M.dureeArret(f, e, op, 500); assert.equal(d.total - M.dureeArret(f, e, op).total, 500); assert.equal(M.dureeArret(f, e, { ...op, repos: 60 }, 500).total, M.dureeArret(f, e, { ...op, repos: 60 }).total);
});
test('bilan : les temps s’additionnent, le hasard se compare au risque vécu, tout arrêt a son poste', async () => {
  const { bilan, GROUPES } = await import('../server/bilan.js'), X = await import('../shared/regles.js'); assert.deepEqual(Object.values(GROUPES).flat().filter((g) => g !== 'file').sort(), [...Object.keys(X.INCIDENTS), 'bivouac'].filter((x, i, a) => a.indexOf(x) === i).sort());
  const r = new Race({ seed: 5, longueurKm: 60 }); r.inscrire('Ana', { setup: SETUP_DEFAUT }); r.lancer(12); const c = r.cars.find((x) => x.joueur); r.cars = r.cars.filter((x) => x === c || x.id === (c.id ? 0 : 1)); for (const x of r.cars) x.tDepart = 0; assert.equal(bilan(r, 'Ana'), null); r.ordreJoueur('Ana', { type: 'arret', genre: 'repos' });
  for (let k = 0; k < 4000 && c.etat !== 'fini'; k++) { if (k === 40) r.ordreJoueur('Ana', { type: 'arret', genre: 'repos' }); r.dette = 5; r.avancer(0); } const b = bilan(r, 'Ana'); assert.ok(b);
  assert.ok(Math.abs(b.postes.reduce((a, p) => a + p.moi, 0) - b.total) < 10); assert.ok(Math.abs(b.postes.reduce((a, p) => a + p.prevu, 0) - b.prevu.total) < 10); assert.ok(Math.abs(b.secteurs.reduce((a, q) => a + q.reel, 0) - b.total) < 30);
  assert.ok(b.postes.find((p) => p.nom === 'Autres arrêts').moi >= X.INCIDENTS.repos.base * 0.7); for (const x of b.chance) assert.ok(x.attendu >= 0 && Number.isFinite(x.temps)); assert.ok(c.attendu.avarie > 0 && c.attendu.crevaison > 0);
});
test('avaries : aucun des choix n’est toujours le meilleur, et ouvrir la piste coûte des erreurs', () => {
  const f = fiche(SETUP_DEFAUT), x = rng(5), somme = {};
  for (let n = 0; n < 9000; n++) { const a = M.tirerAvarie(0, x); for (const km of [25, 80, 150]) { const h = km / 65, cout = (doux) => { const p = a.pente * (doux ? AVARIES.menage : 1), d = 0.1 + p * h; return (doux ? h * 160 : 0) + (d < 0.9 ? 420 + d * 2150 : 300 + 0.45 * 3750 + 500); }, s = (somme[`${a.avis}-${km}`] ??= [0, 0, 0]); s[0] += M.dureeIncident('avarie', f) + 45; s[1] += cout(true); s[2] += cout(false); } }
  const gagnants = new Set(Object.values(somme).map((s) => s.indexOf(Math.min(...s)))); assert.equal(gagnants.size, 3, JSON.stringify(somme)); assert.ok(M.effetTraces(0) > 1.3 && M.effetTraces(9) < 0.8 && M.effetTraces(9, 1) > M.effetTraces(9));
});
test('fourchette et échelles : bornes cohérentes, crans complets, consignes proposées dans les limites', async () => {
  const E = await import('../shared/echelles.js'), X = await import('../shared/regles.js'), C = await import('../shared/catalog.js'), r = estimer(route, fiche(SETUP_DEFAUT), SETUP_DEFAUT, M.planDefaut(route), { heureDepart: 18 });
  assert.ok(r.min < r.total && r.total < r.max && (r.max - r.min) / r.total < 0.2); for (const [k, q] of Object.entries(E.ECHELLES)) { assert.equal(E.cran(k, 1e9), q.crans.length - 1); assert.equal(E.cran(k, -1e9), 0); }
  for (const [k, l] of Object.entries(X.CRANS)) for (const [v] of l) assert.ok(v >= X.BORNES[k][0] && v <= X.BORNES[k][1]); for (const k in X.CRANS) assert.ok(X.CRANS[k].some(([v]) => v === X.REGLES_DEFAUT[k]), k);
  for (const v of C.VEHICULES) for (const q of E.profil(fiche({ ...SETUP_DEFAUT, vehicule: v.id }))) assert.ok(q.note >= 1 && q.note <= 5);
});

test('son : boucles sans cassure ni saturation, moteurs au bon régime, copilote factuel', async () => {
  const S = await import('../client/son/synthese.js'), { annonce } = await import('../client/son/copilote.js'), { VEHICULES } = await import('../shared/catalog.js'), { SURFACES } = await import('../shared/route.js');
  const sain = (x, nom) => { let m = 0, s = 0; for (const v of x) { assert.ok(Number.isFinite(v), nom); m = Math.max(m, Math.abs(v)); s += v * v; } assert.ok(m <= 1 && Math.sqrt(s / x.length) > 0.05, `${nom} : crête ${m}`); };
  const ferme = (x, nom) => { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); assert.ok(Math.abs(x[0] - x.at(-1)) <= m, `${nom} claque à la reprise`); };
  for (const n of Object.keys(S.BOUCLES)) { const x = S.boucle(n); sain(x, n); ferme(x, n); }
  for (const n of Object.keys(S.BREFS)) { const x = S.bref(n); sain(x, n); assert.ok(Math.abs(x.at(-1)) < 0.03, `${n} coupé net`); }
  for (const s of SURFACES) assert.ok(S.BOUCLES[s.id], `aucun bruit de pneu pour ${s.id}`);
  for (const v of VEHICULES) {
    const M = S.MOTEURS[v.id]; for (let k = 0; k < S.COUCHES; k++) { const { x, rpm } = S.moteur(v.id, k, k % 2 === 0); sain(x, v.id); ferme(x, v.id); assert.ok(Math.abs(rpm / S.regimeCouche(M, k) - 1) < 0.01); }
    assert.ok(M.ralenti < M.max && M.coupure === v.boite.coupure);
  }
  let dit = 0, nb = 0; for (let s = 0; s < 80e3; s += 20) { const a = annonce(route, s, 25, dit); if (!a) continue; nb++; assert.ok(a.jusqua > dit); dit = a.jusqua; assert.ok(!/\b(il faut|ralentis|freine|attaque|passe à)\b/i.test(a.txt), a.txt); } assert.ok(nb > 15);
});

test('boîte : rapports cohérents, pas d’hésitation, coupure et frein moteur réels, régime transmis', async () => {
  const B = await import('../shared/boite.js'), { VEHICULES } = await import('../shared/catalog.js');
  for (const v of VEHICULES) {
    const f = fiche({ ...SETUP_DEFAUT, vehicule: v.id }), b = f.boite, V = b.vitesses; assert.ok(V.every((x, i) => !i || x > V[i - 1]) && V.at(-1) > f.vmax, v.id); assert.ok(b.ralenti < b.max);
    // La boîte ne donne jamais plus que la puissance du moteur, ni un trou d'accélération
    for (let x = 1; x < f.vmax; x++) { const m = Math.max(...V.map((_, k) => B.poussee(b, k, x))); assert.ok(m * x <= b.rendement + 1e-9, `${v.id} ${x}`); if (x > V[0]) assert.ok(m * x > 0.8 * b.rendement, `${v.id} creux à ${x} m/s`); }
    for (const demande of [0, 0.4, 0.8, 1]) for (let x = 3; x < f.vmax; x += 0.5) { let k = 0; for (let n = 0; n < 8; n++) k = B.choisir(b, k, x, demande); assert.equal(B.choisir(b, k, x, demande), k); assert.equal(B.choisir(b, k, x + 0.2, demande) < k, false); const u = B.regime(b, k, x, demande); assert.ok(u > 0 && u <= 1.001, `${v.id} régime ${u}`); }
    assert.ok(B.retenue(f, 0, 12) > B.retenue(f, V.length - 1, 12) * (b.variateur ? 0.99 : 1.5)); assert.ok(b.variateur || B.dureePassage(b, 0.6) > b.coupure);
    const R = { route, t: 0, heureDepart: 11, cars: [], emit() {} }, c = new Car({ id: 0, nom: v.id, f, setup: { ...SETUP_DEFAUT, vehicule: v.id }, plan: M.planDefaut(route), rand: rng(5) }); c.placer(R, 20, 0); R.cars.push(c); c.prochAv = c.prochCrev = c.prochMal = 1e9;
    let sens = 0, t = -9, k = 0, hesite = 0, coupe = 0; while (c.s < 12000 && R.t < 900) { c.step(R); R.t += DT; assert.ok(c.regime >= 0 && c.regime <= 1); if (c.coupe > 0 && c.gaz > 0.5) coupe++; if (c.k !== k) { const q = Math.sign(c.k - k); if (q !== sens && R.t - t < 1.2) hesite++; sens = q; t = R.t; k = c.k; } }
    assert.ok(hesite <= 2, `${v.id} hésite : ${hesite}`); if (b.variateur) assert.equal(c.nbRapports, 0); else assert.ok(c.nbRapports > 10 && c.nbRapports < 120 && coupe > 0, `${v.id} ${c.nbRapports} changements`);
  }
});
test('course suivie : les arrêts et les écarts de tous sont publics, les secrets restent secrets', () => {
  const r = new Race({ seed: 5, longueurKm: 60 }); r.inscrire('Ana', { setup: SETUP_DEFAUT }); r.lancer(12); const c = r.cars[0], avant = r.cleSuivi();
  c.etat = 'arret'; c.op = { genre: 'repos', debut: 100, s: c.s }; r.t = 700; c.repartir(r); assert.notEqual(r.cleSuivi(), avant);
  const x = r.suivi(); assert.deepEqual(Object.keys(x.cars[0]).sort(), ['c', 'h', 'id']); assert.deepEqual(x.cars[0].h, [{ g: 'repos', km: Math.round(c.s / 1000), t: 100, d: 600, pn: null }]);
  const vu = Object.keys(r.live().cl[0]); for (const k of ['plan', 'fuel', 'usure', 'fatigue', 'dmg', 'avarie', 'e.fuel']) assert.ok(!vu.includes(k), k);
});
test('temps forts : une tête qui dure, un duel et des vainqueurs d’étape, sans changer la course', async () => {
  const { RECIT } = await import('../shared/regles.js'), r = new Race({ seed: 5, longueurKm: 300 }); r.lancer(12); const F = () => r.recit.faits.map((f) => f.genre);
  assert.deepEqual(F(), ['depart']); const [a, b] = r.cars, place = (c, i) => { c.etat = 'course'; c.tDepart = 0; c.s = 80000 - i * 1000; c.chrono = Array.from({ length: Math.floor(c.s / 1000) + 1 }, (_, k) => k * (50 + i)); };
  r.t = 5000; r.cars.forEach(place); r.recit.suivre(r); assert.ok(!F().includes('tete')); r.t += RECIT.tete + 100; r.recit.suivre(r); assert.ok(F().includes('tete')); assert.ok(F().includes('etape'));
  for (let k = 0; k < RECIT.duel[0]; k++) r.evt(k % 2 ? a : b, 'double', 'double', (k % 2 ? b : a).id); assert.equal(F().filter((g) => g === 'duel').length, 1);
  r.evt(a, 'crève !', 'incident'); assert.ok(!F().includes('incident')); assert.equal(r.resultat(), null);
});
