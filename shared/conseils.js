// Lecture du plan : ce que l'équipage remarque, et ce qui est en jeu des deux côtés. Jamais la réponse : c'est au joueur de trouver et de choisir.
// Il ne sait rien de plus que le joueur : il raisonne sur la prévision, pas sur le temps qu'il fera vraiment, et ne connaît pas les intentions des rivaux.
import { SURFACES } from './route.js';
import * as M from './model.js';
import { PNEUS } from './catalog.js';
import { METEO } from './regles.js';
import { mot } from './echelles.js';

const suite = (l) => { const o = []; for (const i of l) { const d = o.at(-1); if (d && d[1] === i - 1) d[1] = i; else o.push([i, i]); } return o.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1} à ${b + 1}`)); };
export const ouSecteurs = (l) => { const g = suite(l); return `${l.length > 1 ? 'Secteurs' : 'Secteur'} ${g.length < 2 ? g[0] : g.length > 3 ? `${g.slice(0, 3).join(', ')}…` : `${g.slice(0, -1).join(', ')} et ${g.at(-1)}`}`; };

/** Ce qu'une stratégie fait risquer, en « ennuis attendus » : fautes, roues, pannes, voiture ou pilote à bout. */
export const danger = (r) => r.sorties + 0.6 * r.crevaisons + 0.3 * r.erreurs + r.avaries + 8 * r.pannes + 10 * Math.max(0, Math.max(...r.secteurs.map((q) => q.apres.max)) - 0.6) + 6 * Math.max(0, Math.max(...r.secteurs.map((q) => q.apres.fatigue)) - 0.75);
/** Compare deux plans du joueur. gain : secondes gagnées par r sur base ; risque : ennuis en plus. */
export const comparer = (base, r) => ({ gain: base.total - r.total, risque: danger(r) - danger(base) });

/**
 * Points à regarder dans le plan. ctx : { route, f, setup, plan, est, meteo (prévision par secteur), k0 (premier secteur modifiable), enCourse }.
 * Rend des { id, gravite (1 à savoir, 2 à surveiller, 3 danger), titre, constat, enjeu, secteurs, wiki }, du plus grave au moins grave.
 */
export function lecture({ route, f, setup, plan, est, meteo, k0 = 0, enCourse = false }) {
  const L = [], R = route.secteurs, S = est.secteurs.filter((q) => q.i >= k0), nb = route.bivouacs.length, dit = (id, gravite, titre, constat, enjeu, wiki, secteurs = []) => L.push({ id, gravite, titre, constat, enjeu, wiki, secteurs });
  const ids = (l) => l.map((q) => q.i);

  const seche = est.alertes.find((a) => a.type === 'seche'); if (seche) dit('seche', 3, 'Panne sèche en vue', `Tel quel, le réservoir ne tient pas jusqu’au bout du secteur ${seche.i + 1}.`, 'L’assistance met longtemps à venir. L’essence se joue sur les arrêts, la quantité demandée, le réservoir, l’allure et la pression.', 'bivouacs', [seche.i]);
  const casse = est.alertes.find((a) => a.type === 'casse'); if (casse) dit('casse', 3, 'Casse en vue', `${casse.nom} : à bout vers le secteur ${casse.i + 1}.`, 'Une réparation forcée au bord du chemin est bien plus lente qu’au bivouac. Ce qui use cet organe : l’allure, le terrain, le matériel, et les réparations repoussées.', 'mecanique', [casse.i]);

  const chaud = S.filter((q) => q.risque >= 2), fou = chaud.filter((q) => q.risque >= 3), n = {}; for (const q of chaud) for (const c of M.causesRisque(f, q.avant, { hum: q.humide, nuit: q.nuit, voile: q.voile })) n[c] = (n[c] || 0) + 1;
  const causes = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c).join(' et ');
  if (chaud.length) dit('vite', fou.length > 2 ? 3 : fou.length ? 2 : 1, 'Peu de marge', `Une faute est plus probable qu’ailleurs${causes ? `. Ce qui pèse le plus : ${causes}` : ''}.`, 'Aller vite ici rapporte du temps si tout se passe bien, et une sortie en reprend une bonne partie.', 'erreurs', ids(chaud));
  const calme = S.filter((q) => q.risque === 0 && plan.secteurs[q.i].al < 2 && R[q.i].rough < 0.42 && q.avant.fatigue < 0.5 && q.avant.max < 0.5);
  if (calme.length > R.length * 0.12) dit('lent', 1, 'De la marge en réserve', 'Chemin correct, pilote en forme, bonnes conditions annoncées, et une allure sage.', 'Cette réserve épargne la voiture pour la suite. Elle laisse aussi du temps aux rivaux.', 'allures', ids(calme));

  // Pneus : étape par étape, comparés au meilleur des quatre sans dire lequel
  const N = R.length / (nb + 1), faux = []; for (let k = 0; k <= nb; k++) { const l = S.filter((q) => Math.floor(q.i / N) === k); if (!l.length || l[0].i < k0) continue; const hum = l.reduce((t, q) => t + q.humide, 0) / l.length, note = M.notesPneus(route, R[l[0].i].s0, R[l.at(-1).i].s1, hum), e = l[0].avant.pneu, d = Math.max(...note) - note[e]; if (d > M.ECART_PNEU) faux.push({ k, l, e, d, hum }); }
  if (faux.length) { const x = faux.sort((a, b) => b.d - a.d)[0]; dit('pneus', x.d > 0.14 ? 2 : 1, `Pneus ${PNEUS[x.e].nom} à la peine`, `Étape ${x.k + 1}, ${x.hum > 0.4 ? 'avec l’humidité annoncée' : `surtout sur ${dominant(R, x.l)}`}, ils accrochent moins que d’autres.`, 'Changer de train prend du temps et puise dans le stock. Un pneu spécialisé perd aussi plus dès que le sol change.', 'pneus', ids(x.l)); }
  const lisse = S.filter((q) => q.apres.usure > 0.8); if (lisse.length) dit('usure', lisse.length > 3 ? 3 : 2, 'Pneus en fin de vie', 'Ils glissent davantage et crèvent bien plus souvent.', 'Les faire durer économise un arrêt et un train. Chaque kilomètre de plus augmente la chance de crever.', 'pneus', ids(lisse));
  const stock = Object.values(setup.stock).reduce((a, b) => a + b, 0), changes = est.arrets.filter((a) => a.op.pneu >= 0).length;
  if (!enCourse && changes > stock) dit('stock', 2, 'Stock de pneus court', 'Le plan demande plus de trains que tu n’en emportes. Ensuite, l’équipage roule sur des pneus de dépannage déjà usés.', 'Chaque train coûte du budget, et change plus souvent veut dire plus d’arrêts.', 'pneus');
  else if (!enCourse && stock - changes >= 3) dit('surplus', 1, 'Beaucoup de pneus en stock', 'Le plan en laisse plusieurs de côté.', 'C’est une assurance contre la météo et les crevaisons. C’est aussi du budget qui n’est pas ailleurs.', 'pneus');

  const sable = S.filter((q) => R[q.i].surf[0] > 0.45 && plan.secteurs[q.i].pr !== 0), dur = S.filter((q) => R[q.i].surf[2] + R[q.i].surf[5] > 0.55 && plan.secteurs[q.i].pr === 0);
  if (sable.length) dit('sable', sable.length > 3 ? 2 : 1, 'Des pneus gonflés dans le sable', 'Plus ils sont durs, plus ils s’enfoncent : la voiture peine et boit davantage.', 'Des pneus mous flottent mieux, mais limitent la vitesse et craignent les cailloux.', 'pneus', ids(sable));
  if (dur.length) dit('dur', 2, 'Des pneus mous sur sol dur', 'Sur la roche et le goudron, ils s’usent et crèvent bien plus.', 'Des pneus durs roulent mieux ici, mais s’enfoncent dès que le sable revient.', 'pneus', ids(dur));

  const regl = est.reglages.filter((i) => i >= k0); if (regl.length) dit('pression', regl.length > 3 ? 2 : 1, 'Des arrêts pour la pression', 'Le plan change la pression loin d’un arrêt au bivouac : l’équipage devra s’arrêter au bord du chemin.', 'Chaque réglage coûte quelques minutes. Garder la même pression coûte de la vitesse, des crevaisons ou du carburant selon le sol.', 'pneus', regl);
  const las = S.filter((q) => q.apres.fatigue > 0.75); if (las.length) dit('fatigue', las.length > 4 ? 3 : 2, 'Pilote épuisé', 'La fatigue ralentit et multiplie les fautes et les erreurs de route.', 'Dormir arrête la voiture, mais les réparations avancent pendant ce temps, et la nuit on roule de toute façon moins vite.', 'fatigue', ids(las));
  const use = S.filter((q) => q.apres.max > 0.65); if (use.length && !casse) dit('mecanique', use.length > 4 ? 3 : 2, 'Mécanique en souffrance', `Un organe est ${mot('degats', 0.7)} pendant ${use.length > 1 ? 'plusieurs secteurs' : 'un secteur'}. Une avarie de plus peut suffire à le casser.`, 'Réparer coûte du temps tout de suite. Attendre coûte de la vitesse et laisse moins de marge face à un imprévu.', 'mecanique', ids(use));

  const gris = S.filter((q) => meteo[q.i].risquePluie > 0.35 || meteo[q.i].risqueVoile > 0.35), vif = gris.filter((q) => plan.secteurs[q.i].al >= 3);
  if (vif.length && plan.regles.meteo === 0) dit('meteo', vif.length > 3 ? 2 : 1, 'Attaque sous un ciel menaçant', 'La consigne actuelle garde l’allure même si le sol se détrempe ou si la vue se bouche.', 'Si le mauvais temps passe à côté, tu gagnes sur les prudents. S’il tombe, c’est là que les courses se perdent.', 'meteo', ids(vif));
  const mouille = gris.filter((q) => meteo[q.i].humide > METEO.mauvais); if (plan.regles.pari === 'sec' && mouille.length > R.length * 0.12) dit('pari', 1, 'Un vrai pari sur le sec', 'La prévision annonce une bonne part de sol mouillé, et tes pneus seront choisis pour le sec.', 'Les prévisions lointaines se trompent souvent, dans les deux sens.', 'meteo', ids(mouille));

  if (!enCourse) {
    const nuit = S.filter((q) => q.nuit > 0.5); if (setup.phares === 'serie' && nuit.length > R.length * 0.2) dit('phares', 2, 'Beaucoup de nuit, peu de lumière', 'De nuit, la vitesse s’arrête à ce que le pilote voit.', 'Un meilleur éclairage coûte cher, et le brouillard ne se perce pas comme la nuit claire.', 'meteo', ids(nuit));
    if (est.crevaisons > setup.secours + 1) dit('secours', setup.secours ? 1 : 2, 'Peu de roues de secours', `Crevaisons ${mot('crevaisons', est.crevaisons)} d’après le simulateur. Sans roue, on répare à la mèche, bien plus lentement.`, 'Chaque roue pèse et coûte. Le stock est refait à chaque arrêt au bivouac.', 'incidents');
  }
  return L.sort((a, b) => b.gravite - a.gravite || b.secteurs.length - a.secteurs.length);
}
function dominant(R, l) { const s = SURFACES.map((_, i) => l.reduce((t, q) => t + R[q.i].surf[i], 0)), k = s.indexOf(Math.max(...s)); return ['le sable', 'le gravier', 'la roche', 'la terre', 'la terre dure', 'le goudron'][k]; }
