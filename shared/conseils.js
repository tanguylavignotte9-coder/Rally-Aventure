// Conseiller : relit le plan d'une équipe, montre ses points faibles et essaie des solutions avec le même simulateur que tout le jeu.
// Il ne sait rien de plus que le joueur : il raisonne sur la prévision, pas sur le temps qu'il fera vraiment.
import { SURFACES } from './route.js';
import * as M from './model.js';
import { PNEUS, VEHICULES, OPTIONS, CLES_OPTIONS, BUDGET, coutSetup } from './catalog.js';
import { CRANS, RESERVE, METEO } from './regles.js';
import { mot } from './echelles.js';

const clone = (x) => structuredClone(x);
const suite = (l) => { const o = []; for (const i of l) { const d = o.at(-1); if (d && d[1] === i - 1) d[1] = i; else o.push([i, i]); } return o.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1} à ${b + 1}`)); };
export const ouSecteurs = (l) => { const g = suite(l); return `${l.length > 1 ? 'Secteurs' : 'Secteur'} ${g.length < 2 ? g[0] : g.length > 3 ? `${g.slice(0, 3).join(', ')}…` : `${g.slice(0, -1).join(', ')} et ${g.at(-1)}`}`; };
/** Cran voisin d'une consigne : sens -1 plus tôt, +1 plus tard. */
export const voisin = (k, v, sens) => { const L = CRANS[k].map(([x]) => x), i = L.reduce((b, x, j) => (Math.abs(x - v) < Math.abs(L[b] - v) ? j : b), 0); return L[i + sens]; };

/** Ce qu'une stratégie fait risquer, en « ennuis attendus » : fautes, roues, pannes, voiture ou pilote à bout. */
export const danger = (r) => r.sorties + 0.6 * r.crevaisons + 0.3 * r.erreurs + 8 * r.pannes + 10 * Math.max(0, Math.max(...r.secteurs.map((q) => q.apres.max)) - 0.6) + 6 * Math.max(0, Math.max(...r.secteurs.map((q) => q.apres.fatigue)) - 0.75);
/** Compare une variante au plan actuel. gain : secondes gagnées ; risque : ennuis en plus. */
export const comparer = (base, r) => ({ gain: base.total - r.total, risque: danger(r) - danger(base) });

/** Verdict sur un point faible, une fois sa solution essayée : 'gaffe', 'mieux', 'prudence' (un choix à faire) ou null (le corriger n'apporterait rien). */
export function juger(d, c) {
  if (!c) return d.gravite >= 2 ? 'mieux' : 'prudence';
  if (d.id === 'seche' || d.id === 'casse' || (c.gain > 480 && c.risque < 0.6) || (c.risque < -5 && c.gain > -600)) return 'gaffe';
  if (c.gain > 60 && c.risque < 0.6) return 'mieux';
  return c.risque < -0.6 && c.gain > 900 * c.risque ? 'prudence' : null;
}
/**
 * Points faibles du plan. ctx : { route, f, setup, plan, est, meteo (prévision par secteur), k0 (premier secteur modifiable), enCourse }.
 * Rend des { id, gravite (1 à regarder, 2 gênant, 3 gaffe), titre, pourquoi, secteurs, b, fix: { nom, s, p } } du plus grave au moins grave.
 */
export function diagnostic({ route, f, setup, plan, est, meteo, k0 = 0, enCourse = false }) {
  const L = [], R = route.secteurs, B = route.bivouacs, S = est.secteurs.filter((q) => q.i >= k0), nb = B.length, reste = BUDGET - coutSetup(setup);
  const P = (g) => { const p = clone(plan); return g(p) === false ? null : p; }, fixP = (nom, g) => { const p = P(g); return p && JSON.stringify(p) !== JSON.stringify(plan) ? { nom, s: setup, p } : null; };
  const fixS = (nom, g) => { if (enCourse) return null; const s = clone(setup); g(s); return coutSetup(s) <= BUDGET ? { nom, s, p: plan } : null; };
  const dit = (id, gravite, titre, pourquoi, secteurs, fix, x = {}) => L.push({ id, gravite, titre, pourquoi, secteurs, fix, ...x });
  /** Dernier bivouac encore devant la voiture, avant ou au début du secteur i. */
  const avantDe = (i) => B.filter((b) => b.secteur <= i && b.secteur > k0 - (enCourse ? 0 : 1)).at(-1);

  // Panne sèche ou organe détruit : le simulateur l'a vu arriver
  const seche = est.alertes.find((a) => a.type === 'seche'); if (seche) { const b = avantDe(seche.i); dit('seche', 3, 'Panne sèche', `Le réservoir ne tient pas jusqu’au secteur ${seche.i + 1}. Attendre l’assistance coûte très cher.`, [seche.i], b ? fixP(`Faire le plein à ${b.nom}`, (p) => Object.assign(p.bivouacs[b.i], { arret: 'oui', plein: 100 })) : fixS('Prendre le grand réservoir', (s) => (s.reservoir = 'long'))); }
  const casse = est.alertes.find((a) => a.type === 'casse'); if (casse) { const b = avantDe(casse.i); dit('casse', 3, 'Réparation forcée au bord du chemin', `${casse.nom} : ${mot('degats', 0.9)} vers le secteur ${casse.i + 1}. Réparer là est bien plus lent qu’au bivouac.`, [casse.i], b ? fixP(`Réparer à ${b.nom}`, (p) => Object.assign(p.bivouacs[b.i], { arret: 'oui', reparer: 'complet' })) : fixP('Ralentir avant', (p) => p.secteurs.forEach((q, i) => { if (i >= k0 && i <= casse.i) q.al = Math.max(0, q.al - 1); }))); }

  // Trop de risques cumulés
  const fou = S.filter((q) => q.risque >= 3 && q.al > 0), chaud = S.filter((q) => q.risque === 2 && q.al > 0);
  const causes = (l) => { const n = {}; for (const q of l) for (const c of M.causesRisque(f, q.avant, { hum: q.humide, nuit: q.nuit, voile: q.voile })) n[c] = (n[c] || 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c).join(' et '); };
  if (fou.length || chaud.length > R.length * 0.15) {
    const l = fou.length ? fou : chaud, c = causes(l);
    dit('vite', fou.length > 2 ? 3 : fou.length ? 2 : 1, 'Trop vite pour les conditions', `L’allure laisse peu de marge${c ? ` : ${c}` : ''}. Une faute y est bien plus probable qu’ailleurs.`, l.map((q) => q.i), fixP('Lever le pied d’un cran', (p) => l.forEach((q) => (p.secteurs[q.i].al = Math.max(0, p.secteurs[q.i].al - 1)))));
  }
  // Occasions laissées de côté
  const mou = S.filter((q) => q.risque === 0 && plan.secteurs[q.i].al < 2 && R[q.i].rough < 0.42 && q.avant.fatigue < 0.5 && q.avant.max < 0.5);
  if (mou.length > R.length * 0.12) dit('lent', 1, 'Trop sage par endroits', 'Chemin correct, pilote en forme, bonnes conditions : le plan n’en profite pas.', mou.map((q) => q.i), fixP('Hausser l’allure d’un cran', (p) => mou.forEach((q) => p.secteurs[q.i].al++)));

  // Pneus : mauvais type étape par étape, ou train usé
  const etapes = Array.from({ length: nb + 1 }, (_, k) => S.filter((q) => Math.floor(q.i / (R.length / (nb + 1))) === k)), faux = [];
  etapes.forEach((l, k) => {
    if (!l.length || l[0].i < k0) return; const hum = l.reduce((t, q) => t + q.humide, 0) / l.length, n = M.notesPneus(route, R[l[0].i].s0, R[l.at(-1).i].s1, hum), m = n.indexOf(Math.max(...n)), e = l[0].avant.pneu, d = n[m] - n[e];
    if (d > M.ECART_PNEU) faux.push({ k, l, m, e, d, hum });
  });
  if (faux.length) {
    faux.sort((a, b) => b.d - a.d); const x = faux[0], b = x.k ? B[x.k - 1] : null, nom = PNEUS[x.m].nom, id = PNEUS[x.m].id, stock = setup.stock[id] || 0;
    const fix = b ? fixPneu() : fixS(`Partir en pneus ${nom}`, (s) => { s.pneuDepart = id; });
    function fixPneu() { if (b.secteur <= k0 && enCourse) return null; const p = P((q) => Object.assign(q.bivouacs[b.i], { arret: 'oui', pneu: id })); const s = clone(setup); if (!stock) { if (enCourse) return null; s.stock[id] = 1; if (coutSetup(s) > BUDGET) { const g = PNEUS.map((q) => q.id).filter((q) => q !== id && s.stock[q] > 1).sort((u, v) => s.stock[v] - s.stock[u])[0]; if (g) s.stock[g]--; } if (coutSetup(s) > BUDGET) return null; } return { nom: `${stock ? '' : 'Acheter et m'}${stock ? 'M' : ''}onter des pneus ${nom} à ${b.nom}`, s, p }; }
    dit('pneus', x.d > 0.14 ? 2 : 1, `Pneus ${PNEUS[x.e].nom} mal adaptés`, `Étape ${x.k + 1} : ${x.hum > 0.4 ? 'avec la pluie annoncée' : `sur ${dominant(R, x.l)}`}, des pneus ${nom} accrocheraient mieux.`, x.l.map((q) => q.i), fix);
  }
  const lisse = S.filter((q) => q.apres.usure > 0.85); if (lisse.length) { const b = avantDe(lisse[0].i); dit('usure', lisse.length > 3 ? 3 : 2, 'Pneus à bout', 'Ils glissent davantage et crèvent bien plus souvent.', lisse.map((q) => q.i), b ? fixP(`Changer de train à ${b.nom}`, (p) => { const o = p.bivouacs[b.i]; o.arret = 'oui'; if (o.pneu === 'auto' || o.pneu === 'garder') o.pneu = PNEUS[M.notesPneus(route, b.s, B[b.i + 1]?.s ?? route.total, meteo[b.secteur].humide).reduce((m, v, k, l) => (v > l[m] ? k : m), 0)].id; }) : null); }
  const stock = Object.values(setup.stock).reduce((a, b) => a + b, 0), changes = est.arrets.filter((a) => a.op.pneu >= 0).length;
  if (!enCourse && changes > stock) dit('stock', 2, 'Pas assez de trains de pneus', 'Le stock s’épuise : l’équipage finira sur des pneus de dépannage déjà usés.', [], fixS('Un train de plus', (s) => s.stock.mixte++));
  else if (!enCourse && stock - changes >= 3) dit('surplus', 1, 'Trop de trains de pneus', 'Plusieurs ne serviront sans doute jamais : cet argent serait mieux placé ailleurs.', [], null);

  // Pression
  const sable = S.filter((q) => R[q.i].surf[0] > 0.45 && plan.secteurs[q.i].pr !== 0), dur = S.filter((q) => R[q.i].surf[2] + R[q.i].surf[5] > 0.55 && plan.secteurs[q.i].pr === 0);
  if (sable.length) dit('sable', sable.length > 3 ? 2 : 1, 'Trop de pression dans le sable', 'Les pneus s’enfoncent : la voiture peine et boit davantage.', sable.map((q) => q.i), fixP('Pression basse dans le sable', (p) => sable.forEach((q) => (p.secteurs[q.i].pr = 0))));
  if (dur.length) dit('dur', 2, 'Pression basse sur sol dur', 'Sur la roche et le goudron, elle abîme les pneus et multiplie les crevaisons.', dur.map((q) => q.i), fixP('Pression moyenne sur sol dur', (p) => dur.forEach((q) => (p.secteurs[q.i].pr = 1))));

  // Pilote et mécanique
  const las = S.filter((q) => q.apres.fatigue > 0.78); if (las.length) { const b = avantDe(las[0].i); dit('fatigue', las.length > 4 ? 3 : 2, 'Pilote épuisé', 'C’est ce qui fait commettre le plus de fautes. Un repos se rattrape vite.', las.map((q) => q.i), b ? fixP(`Un vrai repos à ${b.nom}`, (p) => Object.assign(p.bivouacs[b.i], { arret: 'oui', repos: 40 })) : fixP('Se reposer plus tôt', (p) => (p.regles.repos = 45))); }
  const use = S.filter((q) => q.apres.max > 0.7); if (use.length && !casse) { const b = avantDe(use[0].i); dit('mecanique', use.length > 4 ? 3 : 2, 'Mécanique en souffrance', `Un organe est ${mot('degats', 0.75)} pendant ${use.length > 1 ? 'plusieurs secteurs' : 'un secteur'}. Une réparation au bord du chemin serait bien plus lente qu’au bivouac.`, use.map((q) => q.i), b ? fixP(`Réparer à ${b.nom}`, (p) => Object.assign(p.bivouacs[b.i], { arret: 'oui', reparer: 'complet' })) : fixP('Réparer plus tôt', (p) => (p.regles.reparer = voisin('reparer', p.regles.reparer, -1) ?? p.regles.reparer))); }
  for (const a of est.arrets) { const p = plan.bivouacs[a.b]; if (p.arret !== 'oui' || a.avant.usure > 0.35 || a.avant.max > 0.25 || a.avant.fatigue > 0.3) continue; if (est.arrets.length > 1 && a.avant.fuel > 0.55 * f.res) dit(`inutile${a.b}`, 1, `Arrêt peu utile à ${a.nom}`, 'Tout est encore en bon état à ce moment-là.', [B[a.b].secteur], fixP('Laisser l’équipage décider', (q) => Object.assign(q.bivouacs[a.b], { arret: 'auto', repos: 'auto' })), { b: a.b }); }

  // Météo
  const pluie = S.filter((q) => meteo[q.i].risquePluie > 0.35 || meteo[q.i].risqueVoile > 0.35), vif = pluie.filter((q) => plan.secteurs[q.i].al >= 3);
  if (vif.length && plan.regles.meteo === 0) dit('meteo', vif.length > 3 ? 2 : 1, 'Attaque prévue sous le mauvais temps', 'Rien ne dit au pilote de lever le pied si le sol se détrempe ou si la vue se bouche.', vif.map((q) => q.i), fixP('Consigne : un cran de moins par mauvais temps', (p) => (p.regles.meteo = 1)));
  if (plan.regles.pari === 'sec' && pluie.filter((q) => meteo[q.i].humide > METEO.mauvais).length > R.length * 0.12) dit('pari', 1, 'Pari sur le sec risqué', 'La prévision annonce une bonne part de sol mouillé, mais les pneus seront choisis pour le sec.', pluie.map((q) => q.i), fixP('Suivre la prévision', (p) => (p.regles.pari = 'prevision')));

  // Matériel
  if (!enCourse) {
    if (setup.secours === 0 || (setup.secours === 1 && est.crevaisons > 2.5)) dit('secours', 2, 'Peu de roues de secours', `Crevaisons ${mot('crevaisons', est.crevaisons)} d’après le simulateur, et réparer à la mèche prend bien plus de temps.`, [], fixS('Une roue de secours de plus', (s) => (s.secours = Math.min(RESERVE.secoursMax, s.secours + 1))));
    if (setup.phares === 'serie' && S.filter((q) => q.nuit > 0.5).length > R.length * 0.25) dit('phares', 2, 'Éclairage trop faible', 'Une bonne partie du parcours se fait de nuit.', S.filter((q) => q.nuit > 0.5).map((q) => q.i), fixS('Monter la rampe LED', (s) => (s.phares = 'rampe')));
    if (reste >= 50) dit('budget', 1, 'Budget non dépensé', 'Il ne sera pas gardé pour la prochaine course. Les idées ci-dessous peuvent l’utiliser.', [], null);
  }
  return L.sort((a, b) => b.gravite - a.gravite || b.secteurs.length - a.secteurs.length);
}
function dominant(R, l) { const s = SURFACES.map((_, i) => l.reduce((t, q) => t + R[q.i].surf[i], 0)); return `du ${SURFACES[s.indexOf(Math.max(...s))].nom.toLowerCase()}`.replace('du terre', 'de la terre').replace('du roche', 'de la roche'); }

/** Autres stratégies à essayer. Rend des { nom, s, p } ; `comparer` dit ensuite ce qu'elles valent. */
export function pistes({ route, setup, plan, meteo, k0 = 0, enCourse = false }) {
  const V = [], R = route.secteurs, budget = Math.max(BUDGET, coutSetup(setup));
  const S = (nom, g) => { const s = clone(setup); g(s); if (coutSetup(s) <= budget) V.push({ nom, s, p: plan }); };
  const P = (nom, g) => { const p = clone(plan); g(p); if (JSON.stringify(p) !== JSON.stringify(plan)) V.push({ nom, s: setup, p }); };
  if (!enCourse) {
    for (const v of VEHICULES) if (v.id !== setup.vehicule) S(`Prendre la voiture ${v.nom}`, (s) => (s.vehicule = v.id));
    for (const k of CLES_OPTIONS) for (const o of OPTIONS[k].choix) if (o.id !== setup[k]) S(`${OPTIONS[k].nom} : ${o.nom}`, (s) => (s[k] = o.id));
    // Échanges : une option plus chère payée par une autre moins chère
    for (const a of CLES_OPTIONS) for (const b of CLES_OPTIONS) { if (a === b) continue; const A = OPTIONS[a].choix, C = OPTIONS[b].choix, i = A.findIndex((o) => o.id === setup[a]), j = C.findIndex((o) => o.id === setup[b]); if (i + 1 >= A.length || j < 1) continue; const s = { ...clone(setup), [a]: A[i + 1].id }; if (coutSetup(s) <= budget) continue; s[b] = C[j - 1].id; if (coutSetup(s) <= budget) V.push({ nom: `${A[i + 1].nom} (${OPTIONS[a].nom.toLowerCase()}), payé par ${C[j - 1].nom.toLowerCase()} (${OPTIONS[b].nom.toLowerCase()})`, s, p: plan }); }
    for (const x of PNEUS) { if (x.id !== setup.pneuDepart) S(`Partir en pneus ${x.nom}`, (s) => (s.pneuDepart = x.id)); S(`Un train ${x.nom} de plus`, (s) => s.stock[x.id]++); }
  }
  const tous = (g) => (p) => p.secteurs.forEach((q, i) => i >= k0 && g(q, R[i], meteo[i])), plus = (q) => (q.al = Math.min(4, q.al + 1)), moins = (q) => (q.al = Math.max(0, q.al - 1));
  P('Accélérer partout d’un cran', tous(plus)); P('Ralentir partout d’un cran', tous(moins));
  P('Accélérer sur goudron et terre dure', tous((q, r) => { if (r.surf[4] + r.surf[5] > 0.35) plus(q); })); P('Ménager la voiture sur les chemins cassants', tous((q, r) => { if (r.rough > 0.42) moins(q); }));
  P('Attaquer de jour, lever le pied la nuit', tous((q, r, m) => (m.nuit ? moins(q) : plus(q)))); P('Attaquer seulement par temps sec et de jour', tous((q, r, m) => { if (!m.nuit && m.risque < 0.2) plus(q); }));
  P('Pression basse dans le sable', tous((q, r) => { if (r.surf[0] > 0.4) q.pr = 0; })); P('Pression haute sur roche et goudron', tous((q, r) => { if (r.surf[2] + r.surf[5] > 0.55) q.pr = 2; }));
  for (const [k, n] of [['pneus', 'Changer les pneus'], ['reparer', 'Réparer'], ['repos', 'Se reposer']]) for (const d of [-1, 1]) { const v = voisin(k, plan.regles[k], d); if (v !== undefined) P(`${n} plus ${d < 0 ? 'tôt' : 'tard'}`, (p) => (p.regles[k] = v)); }
  for (const c of [0, 1, 2]) P(['Garder l’allure même par mauvais temps', 'Un cran de moins par mauvais temps', 'Deux crans de moins par mauvais temps'][c], (p) => (p.regles.meteo = c));
  for (const [k, n] of [['sec', 'Parier sur des pneus de sec'], ['pluie', 'Garder des pneus de pluie quoi qu’il arrive']]) P(n, (p) => (p.regles.pari = k));
  route.bivouacs.forEach((b, i) => { if (b.secteur <= k0) return; if (plan.bivouacs[i].arret !== 'non') P(`Passer ${b.nom} sans s’arrêter`, (p) => (p.bivouacs[i].arret = 'non')); P(`Une heure de repos à ${b.nom}`, (p) => Object.assign(p.bivouacs[i], { arret: 'oui', repos: 60 })); });
  return V;
}
/** Range les variantes essayées : ce qui mérite d'être montré, par famille. essais : { nom, s, p, gain, risque }. */
export function trier(essais, max = 3) {
  const plus = (x) => x.gain > 90, sur = (x) => x.risque < -0.6;
  const F = { deux: essais.filter((x) => plus(x) && x.risque < 0.6).sort((a, b) => b.gain - a.gain), audace: essais.filter((x) => plus(x) && x.risque >= 0.6).sort((a, b) => b.gain - 60 * b.risque - (a.gain - 60 * a.risque)), prudence: essais.filter((x) => !plus(x) && sur(x) && x.gain > 900 * x.risque).sort((a, b) => a.risque * 240 - a.gain - (b.risque * 240 - b.gain)) };
  for (const k in F) F[k] = F[k].slice(0, max); return F;
}
