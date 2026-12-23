// Qualité de conduite : une voiture seule sur piste, comparée à ce que l'adhérence permet.
// node tools/telemetrie.js [graine] [km] [départ km] ; TRACE=1 affiche les pires virages.
import { buildRoute, racingLine, STEP, SURFACES } from '../shared/route.js';
import { rng } from '../shared/rng.js';
import { Car, DT } from '../shared/car.js';
import { equipeBot } from '../shared/bots.js';
import * as M from '../shared/model.js';
const seed = +(process.argv[2] || 1), km = +(process.argv[3] || 60), s0 = +(process.argv[4] || 0.02) * 1000, n = +(process.env.N || 5);
const route = racingLine(buildRoute(seed)), rand = rng(seed + 9), pc = (a, b) => `${((100 * a) / (b || 1)).toFixed(1)} %`;
const tot = { t: 0, virage: 0, lent: 0, glisse: 0, derive: 0, hors: 0, ecart: 0, freinVirage: 0, pompage: 0, talus: 0, lat: 0, nlat: 0, dist: 0 };
const surf = SURFACES.map(() => ({ t: 0, g: 0, l: 0 })), pires = [];
for (let b = 0; b < n; b++) {
  const q = equipeBot(route, b, rand), R = { route, t: 0, heureDepart: 11, cars: [], emit() {} }, c = new Car({ id: b, nom: 'b' + b, ...q, rand: rng(seed * 100 + b) });
  c.placer(R, s0, 0); R.cars.push(c); while (c.navI < route.nav.length && route.nav[c.navI].s < s0) c.navI++; while (c.dangI < route.dangers.length && route.dangers[c.dangI].s < s0) c.dangI++;
  let k = 0, sens = 0, ev = null; const fin = Math.min(route.total - 500, s0 + km * 1000), choc = c.choc.bind(c); c.choc = (r, v, g) => { if (g === 'sortie') tot.talus++; choc(r, v, g); };
  while (c.s < fin && R.t < 20000) {
    c.step(R); R.t += DT; if (++k % 5 || c.etat !== 'course' || c.stop || R.t < c.aide + 10 || c.e.creve) continue;
    const i = c.i, v = c.vx, kl = Math.abs(c.r / Math.max(v, 3)), virage = Math.abs(route.KL?.[i] ?? route.K[i]) > 0.008;
    tot.t++; const S = surf[route.SF[i]]; S.t++;
    if (c.glisse > 0.12) { tot.glisse++; S.g++; } if (Math.abs(Math.atan2(c.vy, Math.max(v, 3))) > 0.17) tot.derive++; if (Math.abs(c.d) > route.HW[i]) tot.hors++;
    tot.ecart += Math.abs(c.d - c.pD[Math.max(0, Math.min(c.pH - 1, i + 1 - c.pI))]);
    const sg = c.gaz > 0.25 ? 1 : c.frein > 0.15 ? -1 : 0; if (sg && sens && sg !== sens) tot.pompage++; if (sg) sens = sg;
    if (virage) {
      tot.virage++; const lim = M.vLimite(c.f, c.e, c.allure(R), 1, route.RO[i], route.KV[i], route.SF[i], Math.max(Math.abs(route.KL?.[i] ?? route.K[i]), kl), c.c);
      if (v < 0.72 * lim) { tot.lent++; S.l++; } if (c.frein > 0.15 && c.glisse > 0.08) tot.freinVirage++;
      tot.lat += Math.abs(c.ay) / (M.adherence(c.f, c.e, route.SF[i], 1, c.c.hum) * M.G); tot.nlat++;
      ev ??= { s: c.s, b, g: 0, r: 9 }; ev.g = Math.max(ev.g, c.glisse); ev.r = Math.min(ev.r, v / lim); ev.v = v;
    } else if (ev) { pires.push(ev); ev = null; }
  }
  tot.dist += (c.s - s0) / 1000; tot.temps = (tot.temps || 0) + R.t - c.tArret;
}
console.log(`graine ${seed} : ${(tot.dist / tot.temps * 3600).toFixed(1)} km/h | en virage : trop lent ${pc(tot.lent, tot.virage)}, adhérence utilisée ${pc(tot.lat, tot.nlat)}, frein+glisse ${pc(tot.freinVirage, tot.virage)} | glisse ${pc(tot.glisse, tot.t)}, travers >10° ${pc(tot.derive, tot.t)}, hors chemin ${pc(tot.hors, tot.t)}, écart à la trajectoire ${(tot.ecart / tot.t).toFixed(2)} m, gaz/frein ${(tot.pompage / tot.dist).toFixed(1)}/km, talus ${(tot.talus / tot.dist).toFixed(2)}/km`);
console.log('  ' + surf.map((s, i) => `${SURFACES[i].id} ${pc(s.g, s.t)}`).join(', '));
if (process.env.TRACE) { console.log('glisses', pires.sort((a, b) => b.g - a.g).slice(0, 8).map((e) => `b${e.b} km${(e.s / 1000).toFixed(2)} ${e.g.toFixed(2)}`).join(' | ')); console.log('lenteurs', pires.sort((a, b) => a.r - b.r).slice(0, 8).map((e) => `b${e.b} km${(e.s / 1000).toFixed(2)} ${e.r.toFixed(2)} ${(e.v * 3.6).toFixed(0)}km/h`).join(' | ')); }
