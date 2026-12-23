// Risque et récompense : courses complètes en solo, comparées à l'estimation.
// npm run equilibre -- [plans] [graines]   plans : allure 0 à 4, ou prudent, equilibre, attaque ; ex. npm run equilibre -- 2,3,attaque 1,2,3
import { buildRoute, racingLine } from '../shared/route.js';
import { rng } from '../shared/rng.js';
import { Car, DT } from '../shared/car.js';
import { SETUP_DEFAUT, fiche } from '../shared/catalog.js';
import { planDefaut } from '../shared/model.js';
import { estimer, planConseille } from '../shared/estimate.js';
const plans = (process.argv[2] || '1,2,3,4,equilibre,attaque').split(','), routes = (process.argv[3] || '1,2').split(',').map((g) => racingLine(buildRoute(+g)));
const opts = { heureDepart: 18, vraieMeteo: true }, f = fiche(SETUP_DEFAUT);
for (const nom of plans) {
  const temps = [], n = { talus: 0, prevu: 0, creve: 0, travers: 0, secours: 0, ecart: 0 };
  routes.forEach((route, k) => {
    const plan = isNaN(nom) ? planConseille(route, f, SETUP_DEFAUT, nom, opts) : planDefaut(route, +nom), e = estimer(route, f, SETUP_DEFAUT, plan, opts);
    const R = { route, t: 0, heureDepart: 18, cars: [], emit: (_, txt) => { if (/crève/.test(txt)) n.creve++; if (/manœuvrer/.test(txt)) n.travers++; } }, c = new Car({ id: k, nom, f, setup: SETUP_DEFAUT, plan, rand: rng(k * 77 + 5) });
    c.placer(R, 20, 0); R.cars.push(c); const choc = c.choc.bind(c); c.choc = (r, q, g) => { if (g === 'sortie') n.talus++; choc(r, q, g); };
    while (c.etat !== 'fini' && R.t < 45 * 3600) { c.step(R); R.t += DT; }
    temps.push(R.t / 3600); n.prevu += e.sorties; n.secours += R.nbSecours || 0; n.ecart += R.t / e.total;
  });
  const N = routes.length, m = (x) => (x / N).toFixed(1);
  console.log(`${nom.padEnd(10)} ${(temps.reduce((a, b) => a + b) / N).toFixed(2)} h [${temps.map((x) => x.toFixed(1)).join(' ')}] | par course : talus ${m(n.talus)} (estimé ${m(n.prevu)}), crevaisons ${m(n.creve)}, tête-à-queue ${m(n.travers)}, secours ${m(n.secours)} | réel/estimé ${(n.ecart / N).toFixed(3)}`);
}
