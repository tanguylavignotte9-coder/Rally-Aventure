// Course complète en accéléré : npm run sim -- [graine] [km]
import { buildRoute, racingLine, SURFACES } from '../shared/route.js';
import { rng } from '../shared/rng.js';
import { Car, collisions, DT } from '../shared/car.js';
import { equipeBot, NOMS_BOTS } from '../shared/bots.js';
import { estimer } from '../shared/estimate.js';
const seed = +(process.argv[2] || 1), limite = +(process.argv[3] || 1e9) * 1000, n = +(process.argv[4] || 11);
const route = racingLine(buildRoute(seed)), rand = rng(seed + 9), cars = [], cpt = {}, choix = {}, h = (t) => `${Math.floor(t / 3600)}h${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
const R = { route, t: 0, heureDepart: 9, cars, emit: (c, txt) => { const k = txt.replace(/\(.*|bivouac .*/, ''); cpt[k] = (cpt[k] || 0) + 1; if (process.env.DETAIL && /planté|panne/.test(txt)) console.log(h(R.t), c.nom, c.f.type, txt.slice(0, 12), 'km', (c.s / 1000).toFixed(2), 'd', c.d.toFixed(1), 'pente', route.GR[c.i].toFixed(2), 'surf', route.SF[c.i], 'pneu', c.e.pneu, c.e.usure.toFixed(2), 'hum', c.c.hum.toFixed(2), 'essence', c.e.fuel.toFixed(0), 'avant:', c.av); c.av = txt.slice(0, 30); } };
for (let i = 0; i < n; i++) { const q = equipeBot(route, i, rand), c = new Car({ id: i, nom: NOMS_BOTS[i], ...q, rand: rng(seed * 100 + i) }); c.tDepart = i * 40; c.placer(R, 20, 0); const tr = c.trancher; c.trancher = (r, g, x, a) => { const k = `${g} : ${x}`; choix[k] = (choix[k] || 0) + 1; tr.call(c, r, g, x, a); }; cars.push(c); }
const est = cars.map((c) => estimer(route, c.f, c.setup, c.plan, { vraieMeteo: true }));
const t0 = Date.now(); let doubles = 0; const ordre = new Map();
const surfT = SURFACES.map(() => [0, 0]); let bord = 0, tot = 0, gliss = 0;
const mur = +(process.env.MUR || 900) * 1000; let bloquee = false; const vu = cars.map(() => [0, 0]);
for (let k = 0; !bloquee && Date.now() - t0 < mur && cars.some((c) => c.etat !== 'fini' && c.s < limite) && R.t < 40 * 3600; k++) {
  for (const c of cars) { c.step(R); if (c.s >= limite && c.etat === 'course') { c.etat = 'fini'; c.tFin = R.t - c.tDepart; } }
  collisions(R, cars); R.t += DT;
  if (k % 5000 === 0) for (const c of cars) { const v = vu[c.id]; if (c.s > v[0] + 1 || c.etat !== 'course') { v[0] = c.s; v[1] = R.t; } else if (R.t - v[1] > 1200 && c.s < limite) { bloquee = true; console.log('BLOQUÉE', c.nom, c.s, c.d, c.vx, c.aVoulu, c.stop, c.voie, c.bloque?.nom, route.HW[c.i]); } }
  if (k % 25 === 0) for (const a of cars) { if (a.etat === 'course') { const q = surfT[route.SF[a.i]]; q[0] += a.vx; q[1]++; tot++; if (Math.abs(a.d) > route.HW[a.i]) bord++; if (a.glisse > 0.15) gliss++; }
    for (const b of cars) if (a.id < b.id) { const key = a.id * 99 + b.id, s = Math.sign(a.s - b.s), p = ordre.get(key); if (p && p !== s && a.vx > 3 && b.vx > 3) doubles++; ordre.set(key, s); } }
}
console.log(`calcul ${(Date.now() - t0) / 1000}s, dépassements en piste ${doubles}, contacts ${R.nbContacts || 0}, hors chemin ${(100 * bord / tot).toFixed(2)} %, glisse ${(100 * gliss / tot).toFixed(1)} %`);
console.log('vitesse moyenne :', surfT.map((q, i) => `${SURFACES[i].id} ${(q[0] / q[1] * 3.6).toFixed(0)}`).join(', '));
for (const [i, c] of cars.entries()) console.log([c.nom.padEnd(18), c.f.type.padEnd(9), 'réel ' + h(c.tFin ?? R.t), 'arrêts ' + h(c.tArret), '(prévu ' + h(est[i].tempsArret) + ')', 'vmax ' + Math.round(c.vmaxVue * 3.6), 'fatigue ' + c.e.fatigue.toFixed(2), 'pneus ' + c.e.usure.toFixed(2), 'dégâts ' + Object.values(c.e.dmg).map((x) => x.toFixed(2)).join(' '), 'essence ' + Math.round(c.e.fuel)].join('  '));
console.log(cpt); console.log('dilemmes tranchés :', choix);
if (limite < 1e9) { const p = cars.map((c, i) => c.tFin / est[i].secteurs.filter((q) => route.secteurs[q.i].s1 <= limite).at(-1)?.tFin); console.log('réel / estimé :', p.map((x) => x.toFixed(3)).join(' ')); }
else console.log('réel / estimé :', cars.map((c, i) => (c.tFin / est[i].total).toFixed(3)).join(' '));
