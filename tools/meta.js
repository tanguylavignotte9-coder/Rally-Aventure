// Y a-t-il un choix toujours gagnant ? Pour chaque parcours, cherche la meilleure voiture équipée sous le budget, puis compte les vainqueurs.
// npm run meta -- [graines] ; ex. npm run meta -- 1,2,3. Sans argument : deux parcours de chaque caractère, répartis sur les cœurs.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { buildRoute, racingLine, CARACTERES } from '../shared/route.js';
import { VEHICULES, OPTIONS, CLES_OPTIONS, SETUP_DEFAUT, BUDGET, coutSetup, fiche } from '../shared/catalog.js';
import { estimer, planConseille } from '../shared/estimate.js';

const o = { heureDepart: 18, vraieMeteo: true };
function etudier(graine) {
  const route = racingLine(buildRoute(graine)), vus = new Map();
  const temps = (s) => { const k = JSON.stringify(s); if (!vus.has(k)) { const f = fiche(s); vus.set(k, coutSetup(s) > BUDGET ? 1e9 : estimer(route, f, s, planConseille(route, f, s, 'equilibre', o), o).total); } return vus.get(k); };
  const base = { ...SETUP_DEFAUT, stock: { sable: 1, mixte: 2, dur: 2, boue: 0 } }, R = { graine, caractere: route.caractere.id, voitures: {}, effets: {} };
  let mieux = null;
  for (const v of VEHICULES) {
    let s = { ...base, vehicule: v.id, moteur: 'fiable', suspension: 'mixte', protection: 'legere', phares: 'large', pieces: 'mini' }, t = temps(s);
    for (let tour = 0; tour < 2; tour++) { let bouge = false; for (const k of CLES_OPTIONS) for (const c of OPTIONS[k].choix) { const x = { ...s, [k]: c.id }, u = temps(x); if (u < t - 1) { s = x; t = u; bouge = true; } } if (!bouge) break; }
    // Échanges de deux options à la fois, pour sortir des impasses du budget
    for (const a of ['moteur', 'suspension', 'phares']) for (const b of ['moteur', 'suspension', 'phares']) if (a < b) for (const x of OPTIONS[a].choix) for (const y of OPTIONS[b].choix) { const z = { ...s, [a]: x.id, [b]: y.id }, u = temps(z); if (u < t - 1) { s = z; t = u; } }
    R.voitures[v.id] = t; if (!mieux || t < mieux.t) mieux = { t, s };
  }
  // Ce que pèse chaque option autour de ce meilleur ensemble, budget mis à part
  for (const k of CLES_OPTIONS) R.effets[k] = Object.fromEntries(OPTIONS[k].choix.map((c) => { const s = { ...mieux.s, [k]: c.id }, f = fiche(s); return [c.id, Math.round((estimer(route, f, s, planConseille(route, f, s, 'equilibre', o), o).total - mieux.t) / 60)]; }));
  R.meilleur = mieux.s; R.temps = mieux.t; return R;
}
if (process.argv[2] === '--un') { for (const g of process.argv[3].split(',')) console.log(JSON.stringify(etudier(+g))); }
else {
  let graines = process.argv[2]?.split(',').map(Number);
  if (!graines) { graines = []; const n = {}; for (let g = 1; graines.length < 2 * CARACTERES.length; g++) { const c = buildRoute(g, 60).caractere.id; if ((n[c] = (n[c] || 0) + 1) <= 2) graines.push(g); } }
  const file = [...graines], res = [], coeurs = Math.min(availableParallelism(), graines.length);
  await Promise.all(Array.from({ length: coeurs }, async () => { while (file.length) { const g = file.shift(); await new Promise((ok) => { const p = spawn(process.execPath, [new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), '--un', String(g)], { stdio: ['ignore', 'pipe', 'inherit'] }); let t = ''; p.stdout.on('data', (d) => (t += d)); p.on('close', () => { if (t) res.push(JSON.parse(t)); ok(); }); }); } }));
  res.sort((a, b) => a.caractere.localeCompare(b.caractere) || a.graine - b.graine);
  const m = (x, r) => String(Math.round((x - r) / 60)).padStart(4);
  for (const r of res) console.log(r.caractere.padEnd(10), String(r.graine).padStart(3), `${(r.temps / 3600).toFixed(2)} h`, VEHICULES.map((v) => `${v.id} ${m(r.voitures[v.id], r.temps)}`).join('  '), '|', [r.meilleur.vehicule, ...CLES_OPTIONS.map((k) => r.meilleur[k])].join(' '));
  console.log('\nMinutes perdues par rapport au meilleur ensemble, par parcours');
  for (const k of CLES_OPTIONS) for (const c of OPTIONS[k].choix) console.log(`${k}:${c.id}`.padEnd(22), res.map((r) => String(r.effets[k][c.id]).padStart(5)).join(''));
  console.log('\nPart des parcours où chaque choix gagne');
  const part = (nom, l) => { const n = {}; for (const x of l) n[x] = (n[x] || 0) + 1; console.log(nom.padEnd(12), Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / l.length)} %`).join(', ')); };
  part('voiture', res.map((r) => r.meilleur.vehicule)); for (const k of CLES_OPTIONS) part(k, res.map((r) => r.meilleur[k]));
}
