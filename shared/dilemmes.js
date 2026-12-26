// Dilemmes : les moments où l'équipage demande au stratège de trancher. Aucune réponse n'est bonne à coup sûr.
// Sans réponse à temps, la consigne du plan décide (`parDefaut`). L'effet de chaque choix est appliqué par la voiture (`shared/car.js`).
import * as M from './model.js';
import { AVIS, AVARIES, DILEMMES, CONSIGNES, INCIDENTS, REGLES_DEFAUT, BOTS } from './regles.js';
import { prevision, tempsPrevu } from './weather.js';

const minutes = (s) => { const m = s / 60, p = m < 12 ? 2 : m < 40 ? 5 : 10; return `${Math.max(1, Math.round((m * 0.75) / p) * p || 1)} à ${Math.round((m * 1.35) / p) * p} min`; };
/** Ce que l'équipage fait seul face à une avarie, selon la consigne et son propre avis. */
export const parDefaut = (d, regles, avarie) => (d.genre === 'avarie' ? (regles.avarie === 'equipage' ? ['risquer', 'menager', 'reparer'][avarie?.avis ?? 1] : regles.avarie) : d.genre === 'bivouac' ? 'plan' : regles[d.genre] ?? REGLES_DEFAUT[d.genre]);
/** Ordre préparé pour un bivouac : 'plan', 'passer' ou 'arreter', d'après ce que font les rivaux. juste : pas assez d'essence pour passer. */
export function ordrePrepare(ordre, rivaux, juste, attente = 0) {
  if (ordre === 'file') return attente > 60 && !juste ? 'passer' : 'plan';
  const la = rivaux.some((r) => r.la), passe = rivaux.some((r) => r.passe || (r.devant && !r.la)); if (ordre === 'contre') return la && !juste ? 'passer' : 'plan';
  return ordre === 'imiter' ? (la ? 'arreter' : passe && !juste ? 'passer' : 'plan') : 'plan';
}
/**
 * Un dilemme lent s'annonce-t-il ? Regarde la route loin devant avec la prévision, jamais avec le vrai temps. s : position ; h : heure actuelle.
 * limite : position après laquelle la consigne décide.
 */
export function guetter(route, s, h, genre) {
  const L = DILEMMES.lent, a = s + L.horizon[0], z = Math.min(route.total - 20e3, s + L.horizon[1]), quand = (x) => h + (x - s) / 1000 / L.vitesse;
  if (genre === 'crue') {
    const G = route.dangers.filter((g) => g.forme === 'gue' && g.s > a && g.s < z + L.zone), voir = (g) => prevision(route, g.s, quand(g.s), h).crue, p = G.find((g) => g.s < z && voir(g) > L.crue); if (!p) return null;
    const Z = G.filter((g) => g.s >= p.s && g.s < p.s + L.zone && voir(g) > L.crue * 0.8); return Z.length < 2 ? null : { genre, s0: p.s, s1: Z.at(-1).s + 50, nb: Z.length, limite: p.s - 6000 };
  }
  // Le ciel doit pouvoir changer selon l'heure de passage, sinon il n'y a rien à décider
  for (let x = a; x < z; x += 12e3) { const m = prevision(route, x, quand(x), h); if (m.risque < L.ciel) continue; const tot = prevision(route, x, quand(x) - 0.4, h).risque, tard = prevision(route, x, quand(x) + 0.7, h).risque; if (Math.min(tot, tard) < m.risque - 0.15) return { genre, s0: x, temps: tempsPrevu(m).id, risque: m.risque, confiance: m.confiance, limite: x - 25e3 }; else return null; }
  return null;
}
/** Nom d'une réponse, pour le journal de bord. */
export const nomChoix = (genre, choix) => (genre === 'bivouac' ? { plan: 'suivre le plan', passer: 'passer sans s’arrêter', arreter: 's’arrêter et tout remettre en état' }[choix] : CONSIGNES[genre][choix].toLowerCase());
/** Combien de temps le joueur a pour répondre, en secondes, ou null si on ne sait pas. */
export const delaiReponse = (d, t, s) => (d.fin ? d.fin - t : d.limite ? Math.max(0, d.limite - s) / (DILEMMES.lent.vitesse / 3.6) : null);
/** De quoi parle un dilemme, en quelques mots. */
export const SUJETS = { avarie: 'une pièce a lâché', poussiere: 'coincé dans la poussière', bivouac: 'un bivouac disputé', crue: 'des gués en crue devant', ciel: 'le ciel se gâte devant', malade: 'un équipier malade' };
/** Réponses possibles, par genre. */
export const REPONSES = { avarie: Object.keys(CONSIGNES.avarie).filter((k) => k !== 'equipage'), ...Object.fromEntries(['poussiere', 'crue', 'ciel', 'malade'].map((k) => [k, Object.keys(CONSIGNES[k])])), bivouac: ['plan', 'passer', 'arreter'] };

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
  const loin = Math.max(0, Math.round((d.s0 - s) / 1000));
  if (d.genre === 'crue') return {
    titre: 'Des gués en crue devant', situation: `La pluie grossit l’eau. ${d.nb} gués pourraient être en crue à partir du km ${Math.round(d.s0 / 1000)}, ${loin ? `dans ${loin} km` : 'tout près'}. C’est une prévision : l’eau peut être plus basse, ou plus haute.`,
    options: [
      { id: 'foncer', nom: CONSIGNES.crue.foncer, pour: 'Aucune minute perdue. Si l’eau est plus basse que prévu, tu as tout gagné.', contre: 'Plus on entre vite dans l’eau, plus le moteur risque d’en aspirer.' },
      { id: 'pas', nom: CONSIGNES.crue.pas, pour: 'Bien moins de risques pour le moteur.', contre: 'Du temps perdu à chaque gué haut, et l’eau freine plus longtemps la voiture.' },
      { id: 'attendre', nom: CONSIGNES.crue.attendre, pour: `L’équipage dort ${Math.round(INCIDENTS.attente.base / 60)} minutes devant le premier gué haut. L’eau peut baisser entre-temps.`, contre: 'S’il pleut encore, elle peut aussi monter. Les rivaux, eux, avancent peut-être.' },
    ],
  };
  if (d.genre === 'ciel') return {
    titre: 'Le ciel se gâte devant', situation: `${{ orage: 'Un orage', pluie: 'De la pluie', mouille: 'Un sol détrempé', brouillard: 'Du brouillard', tempete: 'Une tempête de sable' }[d.temps] ?? 'Du mauvais temps'} t’attend sans doute vers le km ${Math.round(d.s0 / 1000)}, ${loin ? `dans ${loin} km` : 'tout près'}. La ligne « Météo » de la frise, dans « Stratégie », montre ce qui change en passant plus tôt ou plus tard.`,
    options: [
      { id: 'plan', nom: CONSIGNES.ciel.plan, pour: 'Rien ne change, et la prévision peut se tromper.', contre: 'Si elle dit vrai, tu passes au mauvais moment.' },
      { id: 'forcer', nom: CONSIGNES.ciel.forcer, pour: 'Un cran d’allure en plus jusque-là : une chance de passer avant le pire.', contre: 'Plus de fautes et d’usure tout de suite, et le mauvais temps peut arriver plus tôt que prévu.' },
      { id: 'lever', nom: CONSIGNES.ciel.lever, pour: 'Un cran de moins jusque-là : la voiture et le pilote soufflent, et le plus dur peut passer devant toi.', contre: 'Du temps perdu à coup sûr, et le mauvais temps peut durer.' },
    ],
  };
  if (d.genre === 'malade') return {
    titre: 'Un équipier malade', situation: `Un équipier a mal au ventre. Personne ne sait combien de temps cela durera. Le pilote se fatigue plus vite, et le copilote lit moins bien la route. En ce moment, ${ou}.`,
    options: [
      { id: 'continuer', nom: CONSIGNES.malade.continuer, pour: 'Cela peut passer tout seul en une heure.', contre: 'Cela peut aussi durer, avec de la fatigue et des erreurs de route.' },
      { id: 'menager', nom: CONSIGNES.malade.menager, pour: 'L’équipage se remet plus vite, et la voiture souffle.', contre: 'Un cran d’allure en moins tant que cela dure.' },
      { id: 'repos', nom: prochain ? 'Dormir au prochain bivouac' : 'Dormir au bivouac', pour: `Une heure de sommeil le remet sur pied, et efface de la fatigue.`, contre: prochain ? 'Un long arrêt, peut-être pour un mal qui serait déjà passé.' : 'Il n’y a plus de bivouac avant l’arrivée : autant dire continuer.' },
    ],
  };
  const b = route.bivouacs[d.b], suite = route.bivouacs[d.b + 1], op = M.decisionBivouac(route, plan, f, e, d.b), dist = Math.round(((suite?.s ?? route.total) - b.s) / 1000), juste = e.fuel < M.besoinEssence(route, plan, f, s, suite?.s ?? route.total) * 1.1;
  const vus = d.rivaux.map((r) => `${nom(r.id)} ${r.la ? 'est à l’arrêt là-bas' : r.passe ? 'ne s’est pas arrêté' : r.devant ? 'roule juste devant' : 'suit de près'}`);
  const file = d.attente > 60 ? `L’assistance est occupée : en arrivant maintenant, tu attendrais environ ${Math.round(d.attente / 60)} min.` : 'L’assistance est libre en ce moment.';
  return {
    titre: `Bivouac ${b.nom}`, situation: `${vus.join(', ')}. ${file} Après ce bivouac, ${suite ? 'le suivant' : 'l’arrivée'} est à ${dist} km. ${juste ? 'Le carburant à bord ne suffira sans doute pas pour y aller.' : 'Le carburant à bord devrait suffire pour y aller.'}`,
    options: [
      { id: 'plan', nom: 'Suivre le plan', pour: op ? 'L’équipage prévoit de s’arrêter, avec ce que demande le plan.' : 'L’équipage prévoit de passer sans s’arrêter.', contre: 'Le plan ne tient pas compte des rivaux.' },
      { id: 'passer', nom: 'Passer sans s’arrêter', pour: 'Des places gagnées sur la piste, devant la poussière des autres.', contre: juste ? 'La panne sèche guette, et tout ce qui est usé le restera.' : 'Pneus, fatigue et casse s’accumulent jusqu’au prochain arrêt.' },
      { id: 'arreter', nom: 'S’arrêter et tout remettre en état', pour: 'Une voiture et un équipage plus frais pour la suite.', contre: 'Un arrêt plus long, une place occupée quand les autres arrivent, et le risque de repartir dans la poussière.' },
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
  if (d.genre === 'crue') return r < 0.1 + 0.5 * a ? 'foncer' : r < 0.85 ? 'pas' : 'attendre';
  if (d.genre === 'ciel') return r < 0.15 + 0.4 * a ? 'forcer' : r > 0.75 + 0.2 * a ? 'lever' : 'plan';
  if (d.genre === 'malade') return c.e.fatigue > 0.45 ? 'repos' : r < 0.3 + 0.5 * a ? 'continuer' : r < 0.85 ? 'menager' : 'repos';
  if (d.attente > BOTS.file && c.e.usure < 0.6 && c.e.fatigue < 0.6) return 'passer';
  return c.e.usure < 0.55 && c.e.fatigue < 0.5 && r < 0.35 * a ? 'passer' : r > 0.93 ? 'arreter' : 'plan';
}
