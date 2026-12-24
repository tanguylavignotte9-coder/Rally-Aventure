// Dilemmes : les moments où l'équipage demande au stratège de trancher. Aucune réponse n'est bonne à coup sûr.
// Sans réponse à temps, la consigne du plan décide (`parDefaut`). L'effet de chaque choix est appliqué par la voiture (`shared/car.js`).
import * as M from './model.js';
import { AVIS, AVARIES, DILEMMES, CONSIGNES } from './regles.js';

const minutes = (s) => { const m = s / 60, p = m < 12 ? 2 : m < 40 ? 5 : 10; return `${Math.max(1, Math.round((m * 0.75) / p) * p || 1)} à ${Math.round((m * 1.35) / p) * p} min`; };
/** Ce que l'équipage fait seul face à une avarie, selon la consigne et son propre avis. */
export const parDefaut = (d, regles, avarie) => (d.genre === 'avarie' ? (regles.avarie === 'equipage' ? ['risquer', 'menager', 'reparer'][avarie?.avis ?? 1] : regles.avarie) : d.genre === 'poussiere' ? regles.poussiere : 'plan');
/** Réponses possibles, par genre. */
export const REPONSES = { avarie: Object.keys(CONSIGNES.avarie).filter((k) => k !== 'equipage'), poussiere: Object.keys(CONSIGNES.poussiere), bivouac: ['plan', 'passer', 'arreter'] };

/**
 * Présente un dilemme au joueur : la situation, puis ce que chaque choix peut apporter et coûter. Jamais de recommandation.
 * d : dilemme reçu du serveur ; x : route, f, e (état de la voiture), s (position), plan, nom(id) d'une équipe.
 */
export function exposer(d, { route, f, e, s, plan, nom = () => 'un concurrent' }) {
  const prochain = route.bivouacs.find((b) => b.s > s + 700), km = Math.round(((prochain?.s ?? route.total) - s) / 1000), ou = prochain ? `le bivouac ${prochain.nom} est à ${km} km` : `l’arrivée est à ${km} km`;
  if (d.genre === 'avarie' && e.avarie) {
    const p = M.PANNES[e.avarie.k], organe = M.ORGANES.find((o) => o.id === p.organe).nom.toLowerCase();
    return {
      titre: p.nom, situation: `${p.signe}. Avis de l’équipage : ${AVIS[e.avarie.avis].nom}. Sans démonter, il peut se tromper. En ce moment, ${ou}.`,
      options: [
        { id: 'reparer', nom: 'Réparer ici', pour: 'Le problème est réglé pour de bon.', contre: `Environ ${minutes(M.dureeIncident('avarie', f))} au bord du chemin, peut-être pour rien.` },
        { id: 'menager', nom: prochain ? 'Rouler doucement jusqu’au bivouac' : 'Rouler doucement jusqu’à l’arrivée', pour: 'La pièce souffre moins, et le bivouac répare plus vite.', contre: `Du temps perdu à chaque kilomètre. Si c’est grave, la pièce (${organe}) peut lâcher quand même.` },
        { id: 'risquer', nom: 'Garder le rythme', pour: 'Aucun temps perdu si l’alerte est bénigne.', contre: 'Si c’est grave, la casse est rapide, et l’arrêt forcé bien plus long.' },
      ],
    };
  }
  if (d.genre === 'poussiere') return {
    titre: 'Dans la poussière', situation: `${nom(d.autre)} roule juste devant et soulève un nuage. Le pilote voit mal, mais il profite des traces aux bifurcations.`,
    options: [
      { id: 'suivre', nom: 'Rester derrière', pour: 'Des traces à suivre, et une chance que l’autre se trompe ou s’arrête.', contre: 'Le rythme de l’autre, et des dangers vus tard.' },
      { id: 'attaquer', nom: 'Tenter de passer', pour: 'De l’air propre et la route libre si ça réussit.', contre: 'Un cran d’allure en plus en voyant mal : plus de fautes, plus d’usure.' },
      { id: 'relacher', nom: 'Laisser filer', pour: 'La vue revient, la voiture et le pilote soufflent.', contre: 'Quelques minutes abandonnées, et d’autres peuvent revenir.' },
    ],
  };
  const b = route.bivouacs[d.b], suite = route.bivouacs[d.b + 1], op = M.decisionBivouac(route, plan, f, e, d.b), dist = Math.round(((suite?.s ?? route.total) - b.s) / 1000), juste = e.fuel < M.besoinEssence(route, plan, f, s, suite?.s ?? route.total) * 1.1;
  const vus = d.rivaux.map((r) => `${nom(r.id)} ${r.la ? 'est à l’arrêt là-bas' : r.passe ? 'ne s’est pas arrêté' : r.devant ? 'roule juste devant' : 'suit de près'}`);
  return {
    titre: `Bivouac ${b.nom}`, situation: `${vus.join(', ')}. Après ce bivouac, ${suite ? 'le suivant' : 'l’arrivée'} est à ${dist} km. ${juste ? 'Le carburant à bord ne suffira sans doute pas pour y aller.' : 'Le carburant à bord devrait suffire pour y aller.'}`,
    options: [
      { id: 'plan', nom: 'Suivre le plan', pour: op ? 'L’équipage prévoit de s’arrêter, avec ce que demande le plan.' : 'L’équipage prévoit de passer sans s’arrêter.', contre: 'Le plan ne tient pas compte des rivaux.' },
      { id: 'passer', nom: 'Passer sans s’arrêter', pour: 'Des places gagnées sur la piste, devant la poussière des autres.', contre: juste ? 'La panne sèche guette, et tout ce qui est usé le restera.' : 'Pneus, fatigue et casse s’accumulent jusqu’au prochain arrêt.' },
      { id: 'arreter', nom: 'S’arrêter et tout remettre en état', pour: 'Une voiture et un équipage plus frais pour la suite.', contre: 'Un arrêt plus long, et le risque de repartir dans la poussière.' },
    ],
  };
}

/** Dilemme de bivouac : rivaux assez proches pour que l'arrêt se joue contre eux. */
export function rivauxProches(R, c, b) {
  return R.cars.filter((o) => o !== c && o.etat !== 'attente' && o.etat !== 'fini' && Math.abs(o.s - c.s) < DILEMMES.rival).sort((x, y) => Math.abs(x.s - c.s) - Math.abs(y.s - c.s)).slice(0, 3)
    .map((o) => ({ id: o.id, devant: o.s > c.s, la: o.etat === 'arret' && o.op.genre === 'bivouac' && Math.abs(o.s - b.s) < 400, passe: o.s > b.s + 400 && o.dernierBiv !== b.i }));
}
/** Équipes gérées par l'ordinateur : elles pèsent la distance, l'avis de l'équipage et leur tempérament (0 prudent, 1 joueur). */
export function repondreBot(d, c, route) {
  const r = c.rand(), a = c.audace ?? 0.5;
  if (d.genre === 'avarie') { const b = route.bivouacs.find((x) => x.s > c.s + 700), h = ((b?.s ?? route.total) - c.s) / 65e3, danger = AVARIES.pente * AVIS[c.e.avarie.avis].g * h; return danger > 0.45 + 0.4 * a ? 'reparer' : danger > 0.12 + 0.3 * a ? 'menager' : 'risquer'; }
  if (d.genre === 'poussiere') return r < 0.25 + 0.6 * a ? 'attaquer' : r < 0.85 ? 'suivre' : 'relacher';
  return c.e.usure < 0.55 && c.e.fatigue < 0.5 && r < 0.35 * a ? 'passer' : r > 0.93 ? 'arreter' : 'plan';
}
