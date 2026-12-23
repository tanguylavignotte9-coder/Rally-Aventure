// Simulateur de stratégie : parcourt toute la course en une fraction de seconde
// avec les mêmes formules d'adhérence, d'usure et d'arrêt que la course réelle.
import { STEP, racingLine } from './route.js';
import { meteo, prevision } from './weather.js';
import * as M from './model.js';
import { clamp } from './rng.js';
import { INCIDENTS } from './regles.js';

const G = M.G;
/** Écart moyen constaté entre ce calcul et la conduite réelle (fautes, trafic, trajectoire imparfaite). */
export const CALAGE = 1.02;

export function estimer(route, f, setup, plan, { heureDepart = 9, s0 = 0, t0 = 0, etat = null, vraieMeteo = false, maintenant = null } = {}) {
  racingLine(route);
  const e = etat ? structuredClone(etat) : M.etatInitial(f, setup);
  const { KL, RO, SF, GR, KV, N } = route, st = 2, ds = st * STEP;
  const secteurs = [], arrets = [], alertes = [];
  let t = t0, v = s0 > 0 ? 15 : 0, crevaisons = 0, pannes = 0, erreurs = 0;
  const VL = new Float32Array(Math.ceil(route.secteurs[0].s1 / ds) + 4), c = {}, now = maintenant ?? heureDepart;
  for (const q of route.secteurs) {
    if (q.s1 <= s0) continue;
    const b = route.bivouacs.find((x) => x.secteur === q.i);
    if (b && b.s > s0) {
      const op = M.decisionBivouac(route, plan, f, e, b.i, c.hum ?? 0);
      if (op) {
        const d = M.dureeArret(f, e, op), avant = resume(e);
        M.appliquerArret(f, e, op);
        arrets.push({ b: b.i, nom: b.nom, s: b.s, t, duree: d.total, detail: d, op, avant, apres: resume(e) });
        t += d.total + 25; v = 0;
      }
    }
    const { al, pr } = plan.secteurs[q.i], A = M.ALLURES[al];
    const a = Math.floor(Math.max(q.s0, s0) / ds), z = Math.min(Math.floor(q.s1 / ds), Math.floor((N - 1) / st)), n = z - a, tDeb = t, avant = resume(e);
    let vmoy = 0, pc = 0, uMax = 0;
    const blocs = 4; // la météo est actualisée quatre fois par secteur
    for (let bl = 0; bl < blocs; bl++) {
      const i0 = a + Math.floor((n * bl) / blocs), i1 = a + Math.floor((n * (bl + 1)) / blocs), h = heureDepart + t / 3600;
      const m = vraieMeteo ? meteo(route.seed, i0 * ds, h) : prevision(route.seed, i0 * ds, h, now);
      c.hum = vraieMeteo ? m.humide : m.risque; c.pluie = vraieMeteo ? m.pluie : m.risque; c.nuit = m.nuit; c.temp = m.temp;
      for (let i = i0; i <= i1; i++) {
        const j = i * st, k = Math.max(Math.abs(KL[j]), Math.abs(KL[j + 1] || 0));
        VL[i - i0] = M.vLimite(f, e, al, pr, Math.max(RO[j], RO[j + 1] || 0), Math.min(KV[j], KV[j + 1] || 0), SF[j], k, c);
      }
      const muB = 0.55 * (A.grip / 0.77) * G;
      for (let i = i1 - i0 - 1; i >= 0; i--) { const w = Math.sqrt(VL[i + 1] ** 2 + 2 * muB * M.adherence(f, e, SF[(i0 + i) * st], pr, c.hum) * ds); if (w < VL[i]) VL[i] = w; }
      for (let i = i0; i < i1; i++) {
        const j = i * st, si = SF[j], mu = M.adherence(f, e, si, pr, c.hum), rr = M.roulement(e, si, pr, c.hum, RO[j]);
        const P = M.puissance(f, e) * A.gaz, res = f.masse * G * (rr + GR[j]) + 0.6 * f.cda * v * v;
        const Fmax = Math.min(P / Math.max(v, 4), mu * f.masse * G * (f.mot === 4 ? 0.95 : 0.55));
        const cible = VL[i - i0 + 1];
        let F = Fmax, v2 = v * v + (2 * ds * (F - res)) / f.masse;
        if (v2 > cible * cible) { v2 = cible * cible; F = clamp((f.masse * (v2 - v * v)) / (2 * ds) + res, 0, Fmax); }
        const vn = Math.sqrt(Math.max(v2, 4)), vm = (v + vn) / 2, dt = ds / vm, load = clamp((F * vm) / (M.puissance(f, e)), 0, 1);
        const lat = (vm * vm * Math.abs(KL[j])) / (mu * G), u = clamp(Math.hypot(lat, F / (mu * f.masse * G)), 0, 1);
        M.user(f, e, al, pr, si, RO[j], c, vm, u, load, dt);
        pc += M.risqueCrevaison(e, al, pr, si, RO[j], vm) * ds;
        if (e.fuel <= 0) { e.fuel = INCIDENTS.panne.litres; t += INCIDENTS.panne.base; pannes++; alertes.push({ niveau: 3, s: j * STEP, txt: `Panne sèche vers le km ${Math.round((j * STEP) / 1000)} : ${INCIDENTS.panne.base / 60} min perdues. Prévois un plein plus tôt.` }); }
        t += dt * CALAGE; v = vn; uMax = Math.max(uMax, u);
      }
    }
    // Temps perdu en moyenne aux bifurcations mal lues
    let pn = 0; for (const g of route.nav) if (g.s >= Math.max(q.s0, s0) && g.s < q.s1) pn += M.risqueErreur(f, e.fatigue, c.nuit, g.diff);
    erreurs += pn; t += pn * 130;
    const tc = pc * 270; t += tc; crevaisons += pc;
    for (const o of M.ORGANES) if (e.dmg[o.id] >= 0.985) { e.dmg[o.id] = 0.6; t += INCIDENTS.panne.base / f.rep; pannes++; alertes.push({ niveau: 3, s: q.s1, txt: `${o.nom} hors service dans le secteur ${q.i + 1}. Répare plus tôt ou réduis l’allure.` }); }
    vmoy = (q.s1 - Math.max(q.s0, s0)) / (t - tDeb);
    if (e.usure > 0.88) alertes.push({ niveau: 2, s: q.s1, txt: `Pneus à bout (${Math.round(e.usure * 100)} %) en fin de secteur ${q.i + 1}.` });
    if (e.fatigue > 0.85) alertes.push({ niveau: 2, s: q.s1, txt: `Pilote épuisé en fin de secteur ${q.i + 1} : fautes probables.` });
    if (e.fuel < f.res * 0.07) alertes.push({ niveau: 2, s: q.s1, txt: `Réservoir presque vide en fin de secteur ${q.i + 1}.` });
    secteurs.push({ i: q.i, tDeb, tFin: t, heure: (heureDepart + tDeb / 3600) % 24, vmoy, crev: pc, avant, apres: resume(e), nuit: c.nuit, pluie: c.pluie, temp: c.temp });
  }
  return { total: t, secteurs, arrets, crevaisons, erreurs, pannes, alertes, fin: resume(e), tempsArret: arrets.reduce((x, y) => x + y.duree, 0) };
}

const resume = (e) => ({ fuel: e.fuel, usure: e.usure, pneu: e.pneu, fatigue: e.fatigue, dmg: { ...e.dmg }, max: Math.max(...Object.values(e.dmg)) });

/** Propose un plan complet pour un style donné : 'prudent' | 'equilibre' | 'attaque'. */
export function planConseille(route, f, setup, style, opts = {}) {
  const base = { prudent: 1, equilibre: 2, attaque: 3 }[style] ?? 2, plan = M.planDefaut(route, base);
  route.secteurs.forEach((q, i) => {
    let al = base;
    if (q.rough > 0.47 && base > 1) al--;               // on ménage la voiture là où ça casse
    if (q.surf[5] + q.surf[4] > 0.5 && base < 3) al++;   // on attaque où la route est lisse
    if (style !== 'prudent' && i >= 22) al = Math.min(4, al + 1); // tout donner à la fin
    const pr = q.surf[0] > 0.45 ? 0 : q.surf[2] > 0.45 || q.surf[5] > 0.6 ? 2 : 1;
    plan.secteurs[i] = { al, pr };
  });
  Object.assign(plan.regles, style === 'attaque' ? { pneus: 75, reparer: 55, repos: 68 } : style === 'prudent' ? { pneus: 55, reparer: 35, repos: 50 } : {});
  return plan;
}
