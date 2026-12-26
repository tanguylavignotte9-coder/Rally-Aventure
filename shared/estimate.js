// Simulateur de stratégie : parcourt toute la course en une fraction de seconde
// avec les mêmes formules d'adhérence, d'usure et d'arrêt que la course réelle.
import { STEP, racingLine, SECTEURS_PAR_ETAPE, creux, dangerEn, eauGue, vGue } from './route.js';
import { meteo, prevision, humiditePrevue } from './weather.js';
import * as M from './model.js';
import { choisir, regime, poussee, dureePassage, PASSAGE } from './boite.js';
import { clamp } from './rng.js';
import { INCIDENTS, TALUS, PRUDENCE, FOURCHETTE, AVARIES, TRACES, TERRAIN, SERVICE } from './regles.js';

const G = M.G;
/** Part des virages risqués où une erreur trop optimiste finit vraiment dehors (constatée en course). */
const PART_SORTIE = 0.07;
/** En moyenne, on roule derrière quelques voitures. */
const TRACE_MOYENNE = (TRACES.ouvreur + 3 * TRACES.suivi) / 4;
/** Écart moyen constaté entre ce calcul et la conduite réelle (fautes, trafic, trajectoire imparfaite). */
export const CALAGE = 1.02;

export function estimer(route, f, setup, plan, { heureDepart = 9, s0 = 0, t0 = 0, etat = null, vraieMeteo = false, maintenant = null, passees = TERRAIN.moyenne } = {}) {
  racingLine(route);
  const e = etat ? structuredClone(etat) : M.etatInitial(f, setup);
  if (!etat) e.pr = plan.secteurs[0].pr;
  const { KL, SF, GR, KV, TH, N } = route, st = 2, ds = st * STEP;
  const secteurs = [], arrets = [], alertes = [], reglages = [];
  let t = t0, doute = 0, v = s0 > 0 ? 15 : 0, rap = 0, demande = 0, crevaisons = 0, pannes = 0, erreurs = 0, sorties = 0, avaries = 0, pressions = 0, iv = 0, roues = 0; // roues : crevaisons attendues depuis le dernier stock refait
  const VL = new Float32Array(Math.ceil(route.secteurs[0].s1 / ds) + 4), RO = new Float32Array(VL.length * st + 2), c = { passees, pas: plan.regles.crue !== 'foncer' }, now = maintenant ?? heureDepart;
  // Comme en course : au seuil d'urgence, l'équipage répare au bord du chemin
  const seuil = Math.min(0.985, Math.max(0.6, plan.regles.urgence / 100));
  const secourir = (q) => {
    const o = M.ORGANES.reduce((a, x) => (e.dmg[x.id] > e.dmg[a.id] ? x : a)); if (e.dmg[o.id] < seuil) return 0;
    const d = M.dureeIncident('mecanique', f, { dmg: e.dmg, avarie: !!e.avarie }) + 25; for (const x of M.ORGANES) e.dmg[x.id] = Math.min(e.dmg[x.id], INCIDENTS.mecanique.cible); e.avarie = null;
    pannes++; alertes.push({ type: 'casse', i: q.i, nom: o.nom }); return d;
  };
  for (const q of route.secteurs) {
    if (q.s1 <= s0) continue;
    const b = route.bivouacs.find((x) => x.secteur === q.i);
    if (b && b.s > s0) {
      const op = M.decisionBivouac(route, plan, f, e, b.i, humiditePrevue(route, b, heureDepart + t / 3600, vraieMeteo ? (x, h) => meteo(route, x, h, _m).humide : (x, h) => prevision(route, x, h, now).humide));
      if (op) {
        const d = M.dureeArret(f, e, op, SERVICE.attente), avant = resume(e);
        M.appliquerArret(f, e, op);
        arrets.push({ b: b.i, nom: b.nom, s: b.s, t, duree: d.total, detail: d, op, avant, apres: resume(e) });
        t += d.total + 25; v = 0; roues = 0; e.pr = plan.secteurs[q.i].pr;
      }
    }
    const { pr } = plan.secteurs[q.i]; if (pr !== e.pr) { e.pr = pr; t += M.dureeIncident('pression', f) + 40; v = 0; pressions++; reglages.push(q.i); } // hors bivouac, changer la pression demande un arrêt
    let al = plan.secteurs[q.i].al, A;
    const a = Math.floor(Math.max(q.s0, s0) / ds), z = Math.min(Math.floor(q.s1 / ds), Math.floor((N - 1) / st)), n = z - a, tDeb = t, avant = resume(e);
    let vmoy = 0, pc = 0, av = 0, uMax = 0, ps = 0, risque = 0, humide = 0, voile = 0;
    const blocs = 4; // la météo est actualisée quatre fois par secteur
    for (let bl = 0; bl < blocs; bl++) {
      const i0 = a + Math.floor((n * bl) / blocs), i1 = a + Math.floor((n * (bl + 1)) / blocs), h = heureDepart + t / 3600;
      const m = vraieMeteo ? meteo(route, i0 * ds, h, _m) : prevision(route, i0 * ds, h, now);
      c.hum = m.humide; c.pluie = m.pluie; c.nuit = m.nuit; c.temp = m.temp; c.voile = m.voile; c.sable = m.sable; c.crue = m.crue; c.vent = m.vent; c.dir = m.dir; c.alt = m.alt; humide += c.hum / blocs; voile += c.voile / blocs;
      al = M.allureTenue(plan, q.i, c); A = M.ALLURES[al]; doute += (vraieMeteo ? 0 : m.risque * (1 - m.risque)) / blocs / route.secteurs.length;
      // Dureté du chemin dans son état du moment : gués en crue, ornières creusées par les autres
      const O = i0 * st, trou = TERRAIN.ornieres.map((_, si) => creux(si, c)); for (let j = O; j <= Math.min(N - 1, i1 * st + 1); j++) { const g = route.DG[j] ? dangerEn(route, j) : null; RO[j - O] = g && !g.libre && g.forme === 'gue' ? route.RO[j] + TERRAIN.gue * c.crue : route.RO[j] + trou[SF[j]]; }
      for (let i = i0; i <= i1; i++) {
        const j = i * st, k = Math.max(Math.abs(KL[j]), Math.abs(KL[j + 1] || 0));
        VL[i - i0] = M.vLimite(f, e, al, pr, Math.max(RO[j - O], RO[j + 1 - O] || 0), Math.min(KV[j], KV[j + 1] || 0), SF[j], k, c); if (route.DG[j]) VL[i - i0] = Math.min(VL[i - i0], vGue(route, j, c));
      }
      const muB = 0.55 * (A.grip / 0.77) * G;
      for (let i = i1 - i0 - 1; i >= 0; i--) { const w = Math.sqrt(VL[i + 1] ** 2 + 2 * muB * M.adherence(f, e, SF[(i0 + i) * st], pr, c) * ds); if (w < VL[i]) VL[i] = w; }
      const pr0 = M.risqueSortie(f, e, al, c), pv = pr0 * PART_SORTIE, vs = Math.exp(M.marge(f, e, al) / 2); let elan = v; risque += pr0 / blocs;
      const W = M.masse(f, e), Pm = M.puissance(f, e, c), B = f.boite, coup = dureePassage(B, e.dmg.transmission, e.avarie && M.PANNES[e.avarie.k].id === 'boite'); for (let i = i0; i < i1; i++) {
        const j = i * st, si = SF[j], mu = M.adherence(f, e, si, pr, c), ro = RO[j - O], rr = M.roulement(e, si, pr, c.hum, ro) + (route.DG[j] ? eauGue(route, j, c) : 0);
        const k0 = rap; rap = choisir(B, rap, v, demande); const passe = rap !== k0 ? 1 : 0;
        const res = W * G * (rr + GR[j]) + M.trainee(f, v, M.ventFace(c, TH[j]));
        const Fmax = Math.min(Pm * A.gaz * poussee(B, rap, v) * (passe ? Math.max(0, 1 - (coup * v) / ds) : 1), mu * W * G * (f.mot === 4 ? 0.95 : 0.55));
        const cible = VL[i - i0 + 1];
        let F = Fmax, v2 = v * v + (2 * ds * (F - res)) / W;
        if (v2 > cible * cible) { v2 = cible * cible; F = clamp((W * (v2 - v * v)) / (2 * ds) + res, 0, Fmax); }
        const vn = Math.sqrt(Math.max(v2, 4)), vm = (v + vn) / 2, dt = ds / vm, load = clamp((F * vm) / Pm, 0, 1), gaz = vn < v - 0.05 ? PASSAGE.retro : (A.gaz * F) / (Fmax + 1); demande += (gaz - demande) * Math.min(1, 1.2 * dt);
        const lat = (vm * vm * Math.abs(KL[j])) / (mu * G), u = clamp(Math.hypot(lat, F / (mu * W * G)), 0, 1);
        M.user(f, e, al, pr, si, ro, c, vm, u, load, dt, regime(B, rap, vm, F / (Fmax + 1)), passe);
        if (route.DG[j] && c.crue > 0 && dangerEn(route, j).forme === 'gue') av += (AVARIES.frequence * TERRAIN.noyade * M.noyade(c.crue, vm) * dt) / 3600;
        pc += M.risqueCrevaison(e, al, pr, si, ro, vm) * ds;
        if (e.fuel <= 0) { e.fuel = INCIDENTS.panne.litres; t += INCIDENTS.panne.base; pannes++; alertes.push({ type: 'seche', i: q.i }); }
        t += dt * CALAGE; v = vn; uMax = Math.max(uMax, u);
        // Un virage n'est risqué que si l'on y arrive assez vite pour en sortir
        elan = Math.max(vn, elan * 0.985); const V = route.virages; while (iv < V.length && V[iv].s < j * STEP) { const w = V[iv++], vl = Math.sqrt((A.grip * M.talent(f, e) * mu * G) / Math.max(1 / w.r, 1e-4)); if (w.s >= s0 && elan > vl * vs) ps += pv; }
      }
    }
    // Temps perdu en moyenne aux bifurcations mal lues
    let pn = 0; for (const g of route.nav) if (g.s >= Math.max(q.s0, s0) && g.s < q.s1) pn += TRACE_MOYENNE * M.risqueErreur(e.fatigue, c, g.diff);
    erreurs += pn; t += pn * (M.dureeIncident('erreur', f) + 20);
    // Coût moyen des sorties de route : temps, dégâts, roues abîmées
    const choc = (ps * TALUS.degats * (TALUS.choc - 1) ** TALUS.exposant) / f.chocs; e.dmg.suspension = Math.min(1, e.dmg.suspension + choc); e.dmg.chassis = Math.min(1, e.dmg.chassis + choc); e.dmg.refroid = Math.min(1, e.dmg.refroid + 0.35 * choc);
    t += ps * TALUS.temps; sorties += ps; pc += ps * (1 - Math.exp(-((TALUS.choc / TALUS.crevaison) ** 2)));
    // Plus de roue de secours : il faut réparer à la mèche, bien plus lentement
    let sans = 1, terme = Math.exp(-(roues + pc / 2)); for (let k = 0; k < f.secours; k++) { sans -= terme; terme *= (roues + pc / 2) / (k + 1); }
    // Avaries : fréquence moyenne sur le secteur, coût moyen d'une avarie bien ou mal gérée
    q.surf.forEach((p, si) => { if (p > 0.01) for (const x of M.tauxAvaries(f, e, al, q.rough, si, c)) av += (x * p * (t - tDeb)) / 3600; });
    t += av * (AVARIES.cout[0] + AVARIES.cout[1] * M.dureeIncident('avarie', f)); avaries += av; if (e.avarie) M.aggraver(e, t - tDeb, al < 2);
    t += pc * (M.dureeIncident('crevaison', f) + 40 + Math.max(0, sans) * (M.dureeIncident('meche', f) - M.dureeIncident('crevaison', f))); roues += pc; crevaisons += pc;
    t += secourir(q);
    vmoy = (q.s1 - Math.max(q.s0, s0)) / (t - tDeb);
    secteurs.push({ i: q.i, tDeb, tFin: t, heure: (heureDepart + tDeb / 3600) % 24, vmoy, crev: pc, sorties: ps, risque: M.niveauRisque(risque), avant, apres: resume(e), nuit: c.nuit, al, humide, voile, temp: c.temp });
  }
  // Dispersion : chaque incident est rare et indépendant, leurs variances s'ajoutent ; s'y ajoutent la météo mal connue et la part de chance
  const F = FOURCHETTE, ecart = Math.sqrt(sorties * F.sortie ** 2 + crevaisons * F.crevaison ** 2 + erreurs * F.erreur ** 2 + avaries * F.avarie ** 2 + ((t - t0) * (F.chance + F.meteo * doute)) ** 2);
  return { total: t, min: t - F.bas * ecart, max: t + F.haut * ecart, secteurs, arrets, crevaisons, sorties, erreurs, pannes, avaries, pressions, reglages, alertes, fin: resume(e), tempsArret: arrets.reduce((x, y) => x + y.duree, 0) };
}

const _m = {};
const resume = (e) => ({ fuel: e.fuel, usure: e.usure, pneu: e.pneu, fatigue: e.fatigue, dmg: { ...e.dmg }, max: Math.max(...Object.values(e.dmg)) });

/** Propose un plan complet pour un style donné : 'prudent' | 'equilibre' | 'attaque'. */
export function planConseille(route, f, setup, style, opts = {}) {
  const base = { prudent: 1, equilibre: 2, attaque: 3 }[style] ?? 2, plan = M.planDefaut(route, base);
  // Une pression par étape : la changer ailleurs qu'au bivouac arrête la voiture
  for (let k = 0; k < route.secteurs.length; k += SECTEURS_PAR_ETAPE) { const L = route.secteurs.slice(k, k + SECTEURS_PAR_ETAPE), p = (i) => L.reduce((a, q) => a + q.surf[i] / L.length, 0), pr = p(0) > 0.3 ? 0 : p(0) < 0.08 && p(2) + p(4) + p(5) > 0.45 ? 2 : 1; L.forEach((q) => (plan.secteurs[q.i].pr = pr)); }
  Object.assign(plan.regles, style === 'attaque' ? { pneus: 75, pari: 'sec' } : style === 'prudent' ? { pneus: 50, reparer: 30, repos: 45, meteo: 1 } : {});
  // Premier passage à allure constante, pour savoir dans quel état et par quel temps on abordera chaque secteur
  const [bas, haut] = PRUDENCE[style] ?? PRUDENCE.equilibre, n = route.secteurs.length;
  for (const q of estimer(route, f, setup, plan, opts).secteurs) {
    const s = route.secteurs[q.i], doute = (M.incertitude(f, q.avant, { ...q, hum: q.humide }) + M.incertitude(f, q.apres, { ...q, hum: q.humide })) / 2;
    let al = base + (doute < bas ? 1 : doute > haut ? -1 : 0);
    if (s.rough > 0.47 && al > 2) al--; // on ménage la voiture là où ça casse
    if (style !== 'prudent' && q.i === n - 1) al++; // tout donner à la fin
    plan.secteurs[q.i].al = clamp(al, 0, 4);
  }
  return plan;
}
