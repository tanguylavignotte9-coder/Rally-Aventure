// Contenu du wiki. Règle d'or : aucun chiffre écrit à la main. Tout vient des données et des fonctions du moteur,
// si bien qu'un changement d'équilibrage se voit ici sans rien faire. Les tests le vérifient.
// Un bloc est un texte (paragraphe) ou un objet : { h } sous-titre, { l } liste, { t, r } tableau, { c } chiffres, { n } à retenir.
import { SURFACES, BIOMES, DANGERS, FORMES, SECTEURS_PAR_ETAPE } from './route.js';
import { BUDGET, VEHICULES, OPTIONS, PNEUS, SETUP_DEFAUT, fiche, effets, iPneu, CLES_OPTIONS } from './catalog.js';
import * as M from './model.js';
import { TEMPS } from './weather.js';
import { ECHELLES, QUALITES } from './echelles.js';
import { COURSE, RESERVE, INCIDENTS, VARIATION, SERVICE, REPOS, REGLES_DEFAUT, CEDER, SOLEIL, CAUSES, ERREURS, RISQUES, CRANS, PARIS, METEO } from './regles.js';

const nb = (v, dec = 0) => v.toFixed(dec).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
const pc = (v, dec = 0) => `${nb(v * 100, dec)} %`;
const kmh = (v) => `${nb(v * 3.6)} km/h`;
const signe = (v) => { const p = Math.round(v * 100); return p === 0 ? '=' : `${p > 0 ? '+' : '−'}${Math.abs(p)} %`; };
const temps = (s) => { const m = Math.round(s / 60); return s < 120 ? `${nb(s)} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, String(0))}` : ''}`; };
const liste = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`);
const bas = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// ---- Mesures faites avec le moteur, sur la voiture proposée par défaut ----
const REF = fiche(SETUP_DEFAUT), NORMAL = 2, MOYENNE = 1; // allure et pression de référence
const CALME = { hum: 0, pluie: 0, nuit: 0, vis: 0, temp: 20 };
const neuf = (x = {}) => { const e = M.etatInitial(REF, SETUP_DEFAUT); return { ...e, ...x, dmg: { ...e.dmg, ...x.dmg } }; };
const CAS = [['Frais, au sec, de jour', {}, {}], ['Sous la pluie', {}, { hum: 1 }], ['De nuit', {}, { nuit: 1 }], ['Fatigué', { fatigue: 0.75 }, {}], ['Tout à la fois', { fatigue: 0.75 }, { hum: 1, nuit: 1 }]];
/** Usure produite par le moteur du jeu en une heure de conduite type. */
function heure({ f = REF, al = NORMAL, pr = MOYENNE, si = 1, ro = 0.35, c = CALME, e = neuf(), v = 25, u = 0.5, load = 0.5 } = {}) {
  const x = { ...e, dmg: { ...e.dmg } }; M.user(f, x, al, pr, si, ro, c, v, u, load, 3600);
  return { usure: x.usure - e.usure, fatigue: x.fatigue - e.fatigue, essence: e.fuel - x.fuel, dmg: Object.fromEntries(M.ORGANES.map((o) => [o.id, x.dmg[o.id] - e.dmg[o.id]])) };
}
const mu = (k, si, hum = 0, x = {}, pr = MOYENNE) => M.adherence({ grip: 1 }, neuf({ pneu: k, ...x }), si, pr, hum);

// ---- Conseils rattachés aux données ; un test vérifie que chaque entrée du jeu a le sien ----
export const FORME_CONSEIL = {
  sable: 'Le chemin est barré par du sable soulevé en bosses basses.', bosse: 'Une bosse courte : trop vite, la voiture décolle et tape à la réception.', saignee: 'Un fossé étroit creusé par l’eau en travers du chemin.',
  marche: 'Un ressaut du sol à franchir lentement.', racines: 'Des racines en travers du chemin, qui secouent la suspension.', gue: 'Une traversée d’eau, au fond irrégulier.', pont: 'Le chemin se resserre : une seule voiture passe à la fois.',
  ornieres: 'Des sillons profonds dans le sens de la marche.', nids: 'Des trous groupés dans la chaussée.', affaisse: 'Le bord de la route s’est effondré.', pierres: 'Des pierres répandues sur une partie du chemin.',
};
export const CAUSE_CONSEIL = { virage: 'Il freine avant, puis relâche le frein en braquant.', danger: 'Trou, bosse, gué ou ornières droit devant.', 'chemin cassant': 'La surface est mauvaise : aller plus vite abîmerait la suspension.', 'bosse, la voiture décollerait': 'En haut d’une bosse, les pneus se délestent.', 'voiture devant': 'Il attend une ouverture pour doubler.', 'mauvaise visibilité': 'Nuit, pluie ou poussière d’un concurrent.', 'arrêt prévu': 'Bivouac, panne ou consigne que tu as donnée.' };
export const METEO_CONSEIL = { tempete: 'Vue bouchée, refroidissement encrassé. Lever le pied.', orage: 'Sol détrempé et vue réduite. Pneus Boue sur la terre, et de la marge partout.', brouillard: 'Vue bouchée. Le pilote juge moins bien les virages et le copilote les bifurcations.', pluie: 'Sol glissant, qui le reste après l’averse.', mouille: 'Il ne pleut plus, mais l’adhérence n’est pas revenue.', canicule: 'Pneus, moteur et pilote s’usent plus vite.', vent: 'La poussière se dissipe plus vite. Sur du sable sec, une tempête peut se lever.', couvert: 'Rien de gênant.', clair: 'Les meilleures conditions, surtout de jour.' };
const ORGANE_CAUSE = { moteur: 'les longues accélérations à pleine charge et la chaleur', transmission: 'les relances et le sable', suspension: 'les chemins cassants pris trop vite et les réceptions de saut', refroid: 'la charge du moteur et la chaleur', chassis: 'les chocs et les contacts' };

/**
 * Pages du wiki. `route` est le parcours de la course en cours ; les pages le citent, donc elles changent avec lui.
 */
export function pages({ route, meta = {} }) {
  const km = route.total / 1000, plan = M.planDefaut(route), depart = meta.phase && meta.phase !== 'inscription';
  const conso = (f) => (M.besoinEssence(route, plan, f, 0, route.total) / km) * 100;
  const sols = SURFACES.map((_, i) => route.secteurs.reduce((a, q) => a + q.surf[i], 0) / route.secteurs.length);
  const terrains = BIOMES.map((_, i) => route.secteurs.reduce((a, q) => a + q.biomes[i], 0) / route.secteurs.length);
  const P = [], page = (id, groupe, titre, resume, blocs, voir = []) => P.push({ id, groupe, titre, resume, blocs, voir });

  // ==== Découvrir ====
  page('debuter', 'Découvrir', 'Bien débuter', 'Prendre le départ en quelques minutes.', [
    { l: [['Regarde le parcours', 'l’onglet « Parcours » montre la carte, les étapes, les types de sol et le roadbook.'], ['Garde la voiture proposée', 'dans « Préparer », partie « Voiture », tout est déjà rempli avec un choix raisonnable.'], ['Choisis un style de course', 'prudent, équilibré ou attaque : le plan complet se remplit tout seul. La frise montre le terrain, la météo et ton plan sur les mêmes kilomètres ; touche une étape pour la régler.'], ['Lis le bulletin météo', 'il annonce les passages difficiles, et ce que tu peux y faire.'], ['Corrige les gaffes', '« Trouver des améliorations » relit ton plan, montre ce qui cloche et propose des solutions.'], ['Inscris-toi', 'tu peux tout modifier jusqu’au départ.'], ['Reviens quand tu veux', 'pendant la course, les consignes automatiques s’occupent du reste.']], num: true },
    { n: 'Une course complète demande peu de présence : quelques visites pour corriger la stratégie suffisent.' }], ['principe', 'strategie', 'direct']);
  page('principe', 'Découvrir', 'Le principe du jeu', 'Tu diriges l’équipe, l’équipage conduit.', [
    `Rally-Aventure est un rallye-raid télévisé, disputé en temps réel pendant environ ${COURSE.dureeVisee} heures. Tu choisis la voiture et le matériel, tu lis le parcours et la météo, et tu décides quand attaquer, quand s’arrêter et quoi réparer. Le pilote, lui, conduit seul.`,
    { c: [[`${nb(km)} km`, 'parcours actuel'], [`${nb(BUDGET)} k€`, 'budget de chaque équipe'], [String(COURSE.bots), 'équipes de l’ordinateur'], [String(route.bivouacs.length), 'bivouacs']] },
    'Tout le monde a le même budget et les courses sont indépendantes : rien ne se garde d’une course à l’autre. Le parcours est nouveau à chaque fois, mais identique pour tous les concurrents.',
    'La course suit toujours une route ou un chemin tracé, bordé de talus. Il n’y a jamais de zone ouverte.',
    { h: 'Rien n’est scripté' }, 'Chaque voiture obéit à une simulation : le pilote dispose d’un volant, d’un accélérateur et d’un frein, et ce sont les pneus qui décident du reste. Un dépassement, une glisse ou une sortie de route n’est jamais décidé à l’avance.'], ['deroulement', 'physique', 'conduite']);
  page('deroulement', 'Découvrir', 'Déroulement et classement', 'Du départ à l’arrivée.', [
    { l: [['Inscriptions', 'ouvertes jusqu’au départ. Ensuite, la voiture est fixée ; seul le plan de course reste modifiable.'], ['Départ', `les voitures attendent en file et partent une par une, toutes les ${COURSE.ecartDepart} secondes, dans un ordre tiré au sort.`], ['Course', `le parcours est découpé en ${route.secteurs.length} secteurs, avec un bivouac tous les ${SECTEURS_PAR_ETAPE} secteurs.`], ['Arrivée', 'la course se termine quand toutes les voitures ont franchi la ligne.']] },
    { h: 'Le classement se fait au temps' }, 'Chaque voiture est comparée au temps mis par la voiture la plus avancée pour atteindre le même endroit, depuis son propre départ. La première sur la piste n’est donc pas toujours en tête, et le temps passé à l’arrêt compte comme le reste.'], ['bivouacs', 'direct']);
  page('course', 'Découvrir', 'La course actuelle', `${route.depart} → ${route.arrivee}.`, [
    `${depart ? 'La course est partie' : 'Le départ n’a pas encore été donné'}. Cette page décrit le parcours en cours et change à chaque nouvelle course.`,
    { c: [[`${nb(km)} km`, 'longueur'], [String(route.virages.length), 'virages'], [String(route.dangers.length), 'dangers'], [String(route.nav.length), 'bifurcations piégeuses'], [`${nb(route.secteurs.reduce((a, q) => a + q.deniv, 0))} m`, 'de montée cumulée']] },
    { h: 'Sols' }, { t: ['Sol', 'Part du parcours', 'Distance'], r: SURFACES.map((s, i) => [s.nom, sols[i]]).sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, pc(v), `${nb(v * km)} km`]) },
    { h: 'Régions traversées' }, { t: ['Région', 'Part du parcours'], r: BIOMES.map((b, i) => [b.nom, terrains[i]]).filter((x) => x[1] > 0.001).sort((a, b) => b[1] - a[1]).map(([n, v]) => [n, pc(v)]) },
    { h: 'Bivouacs' }, { t: ['Bivouac', 'Kilomètre'], r: route.bivouacs.map((b) => [b.nom, nb(b.s / 1000)]) }], ['sols', 'regions', 'dangers']);

  // ==== La voiture ====
  page('voitures', 'La voiture', 'Les voitures', 'Points forts, points faibles et chiffres.', [
    { t: ['Voiture', 'Prix', 'Puissance', 'Poids', 'Vitesse maxi', 'Motrices', 'Réservoir', 'Consommation ici'], r: VEHICULES.map((v) => { const f = fiche({ ...SETUP_DEFAUT, vehicule: v.id }); return [v.nom, `${v.cout} k€`, `${nb(v.kw * 1.36)} ch`, `${nb(v.masse)} kg`, kmh(v.vmax), `${v.mot} roues`, `${v.res} L`, `${nb(conso(f))} L aux ${nb(100)} km`]; }) },
    'La consommation est estimée sur le parcours actuel, à l’allure normale, avec l’équipement proposé par défaut.',
    ...VEHICULES.flatMap((v) => [{ h: `${v.nom}, ${bas(v.type)}` }, v.desc, { l: [['Pour', v.plus.map(bas).join(', ')], ['Contre', v.moins.map(bas).join(', ')]] }])], ['equipement', 'physique']);
  page('equipement', 'La voiture', 'L’équipement', 'Ce que change chaque option.', [
    `Le budget de ${nb(BUDGET)} k€ couvre la voiture, les options et les pneus.`,
    ...CLES_OPTIONS.flatMap((k) => [{ h: OPTIONS[k].nom }, { t: ['Choix', 'Prix', 'Effets', 'En résumé'], r: OPTIONS[k].choix.map((o) => [o.nom, `${o.cout} k€`, effets(o) || 'aucun', o.desc]) }]),
    { h: 'Roues de secours' }, `De zéro à ${RESERVE.secoursMax} roues, à ${RESERVE.secoursCout} k€ et ${RESERVE.secoursKg} kg pièce. Avec une roue de secours, une crevaison coûte environ ${temps(M.dureeIncident('crevaison', REF))}. Sans roue, il faut réparer à la mèche : environ ${temps(M.dureeIncident('meche', REF))} avec l’équipement par défaut. Le stock est refait à chaque arrêt au bivouac.`], ['voitures', 'incidents']);
  page('pneus', 'La voiture', 'Pneus et pression', 'Le bon pneu sur le bon sol.', [
    `Un train de rechange coûte ${RESERVE.trainCout} k€ et se monte au bivouac. Le stock vaut pour toute la course. S’il ne reste plus de train du type voulu, l’équipage monte des pneus de dépannage déjà usés.`,
    { h: 'Adhérence sur sol sec' }, { t: ['Pneu', ...SURFACES.map((s) => s.nom)], r: PNEUS.map((p, k) => [p.nom, ...SURFACES.map((_, i) => nb(mu(k, i), 2))]), max: true }, 'Plus le nombre est grand, plus la voiture freine et tourne fort. Le meilleur pneu de chaque sol est mis en avant.',
    { h: 'Adhérence sur sol détrempé' }, { t: ['Pneu', ...SURFACES.map((s) => s.nom)], r: PNEUS.map((p, k) => [p.nom, ...SURFACES.map((_, i) => nb(mu(k, i, 1), 2))]), max: true },
    { h: 'Usure et crevaisons' }, { t: ['Pneu', ...SURFACES.map((s) => `Usure, ${bas(s.nom)}`), 'Crevaisons'], r: PNEUS.map((p) => [p.nom, ...SURFACES.map((_, i) => signe(p.use[i] - 1)), signe(p.punct - 1)]) }, `Écarts par rapport au pneu ${PNEUS[iPneu('mixte')].nom.toLowerCase()}.`,
    ...PNEUS.map((p) => ({ l: [[p.nom, bas(p.desc)]] })),
    { h: 'Pneus usés' }, { t: ['Usure', 'Adhérence', 'Risque de crevaison'], r: [0.3, 0.5, 0.7, 0.85, 1].map((u) => [pc(u), signe(mu(1, 1, 0, { usure: u }) / mu(1, 1) - 1), `× ${nb(M.risqueCrevaison(neuf({ usure: u }), NORMAL, MOYENNE, 1, 0.35, 25) / M.risqueCrevaison(neuf(), NORMAL, MOYENNE, 1, 0.35, 25), 1)}`]) },
    { h: 'Pression' }, { t: ['Pression', 'Adhérence, sable', 'Adhérence, roche', 'Freinage du sable', 'Crevaisons', 'Usure', 'Vitesse maxi'], r: M.PRESSIONS.map((p) => [p.nom, signe(p.mu[0] - 1), signe(p.mu[2] - 1), signe(p.crr[0] - 1), signe(p.punct - 1), signe(p.usure - 1), p.vmax < Math.max(...VEHICULES.map((v) => v.vmax)) ? kmh(p.vmax) : 'sans limite']) },
    ...M.PRESSIONS.map((p) => ({ l: [[p.nom, bas(p.desc)]] }))], ['sols', 'bivouacs']);
  page('mecanique', 'La voiture', 'Mécanique et dégâts', 'Ce qui casse, pourquoi, et ce que cela coûte.', [
    `Chaque organe s’abîme de zéro à ${pc(1)}. Les effets restent faibles au début, puis s’aggravent vite.`,
    { t: ['Organe', 'S’abîme avec', 'Effet'], r: M.ORGANES.map((o) => [o.nom, ORGANE_CAUSE[o.id], o.effet]) },
    { h: 'Effets chiffrés' }, { t: ['Dégâts', 'Puissance (moteur)', 'Puissance (transmission)', 'Vitesse sur chemin cassant (suspension)', 'Usure du moteur (refroidissement)', 'Adhérence (châssis)'], r: [0.3, 0.6, 0.9].map((d) => [pc(d), signe(M.puissance(REF, neuf({ dmg: { moteur: d } })) / M.puissance(REF, neuf()) - 1), signe(M.puissance(REF, neuf({ dmg: { transmission: d } })) / M.puissance(REF, neuf()) - 1), signe(M.vConfort(REF, neuf({ dmg: { suspension: d } }), 0.4) / M.vConfort(REF, neuf(), 0.4) - 1), signe(heure({ e: neuf({ dmg: { refroid: d } }) }).dmg.moteur / heure().dmg.moteur - 1), signe(mu(1, 1, 0, { dmg: { chassis: d } }) / mu(1, 1) - 1)]) },
    `Quand un organe atteint le seuil d’urgence (${REGLES_DEFAUT.urgence} % au départ, réglable), l’équipage s’arrête réparer au bord du chemin. C’est bien plus lent qu’au bivouac et cela ne ramène les organes qu’à ${pc(INCIDENTS.mecanique.cible)} de dégâts.`], ['incidents', 'bivouacs', 'consignes']);
  page('physique', 'La voiture', 'La physique', 'Ce que le jeu simule, et ce qu’il simplifie.', [
    `Le serveur recalcule chaque voiture ${nb(1 / COURSE.pas)} fois par seconde et envoie sa position exacte aux joueurs ${COURSE.envois} fois par seconde.`,
    { h: 'Simulé' }, { l: [['Mouvement', 'la voiture avance, dérape et pivote librement. Sous-virage, glisse et tête-à-queue en découlent.'], ['Poids', 'il passe sur l’arrière à l’accélération et en montée, sur l’avant au freinage et en descente.'], ['Pneus', 'chaque sol a son comportement. Sur sol meuble, la voiture glisse un peu avant de trouver son appui ; sur sol dur, elle est précise.'], ['Partage de l’adhérence', 'freiner, accélérer ou retenir la voiture en descente en laisse moins pour tourner.'], ['Moteur et résistances', 'la puissance lutte contre la pente, l’air et le sol. Le sable freine beaucoup.'], ['Suspension', 'la caisse suit les bosses avec son inertie. Elle peut talonner, décoller et abîmer la mécanique à la réception.'], ['Contacts', 'deux voitures qui se touchent se repoussent et s’abîment selon la violence du choc.'], ['Poussière', 'elle gêne la voiture qui suit, moins quand le vent souffle ou que le sol est humide.']] },
    { h: 'Simplifié' }, { l: [['Roues', 'le calcul se fait par essieu, pas roue par roue. Il n’y a ni transfert de poids sur le côté, ni tonneau.'], ['Transmission', 'pas de boîte de vitesses, ni de patinage : la force est plafonnée à l’adhérence disponible.'], ['Poids du carburant', 'la voiture ne s’allège pas quand le réservoir se vide.']] }], ['conduite', 'sols', 'pneus']);

  // ==== L'équipage ====
  page('equipage', 'L’équipage', 'Pilote et copilote', 'Le même niveau pour tout le monde.', [
    'Il n’y a pas d’équipage à choisir : tous les pilotes et tous les copilotes du plateau se valent. Ce qui sépare les équipes, c’est la voiture, le plan et les décisions prises en route.',
    { l: [['Le pilote', 'conduit, juge l’adhérence et les dangers, et se fatigue. Reposé, il se trompe peu ; épuisé, il sort de la route.'], ['Le copilote', 'lit le roadbook. De nuit, dans le brouillard ou très fatigué, il rate plus souvent une bifurcation.'], ['Les deux', 'réparent, changent les roues et dorment pendant les arrêts.']] },
    { h: 'Bifurcations ratées' }, `Sur ce parcours, un équipage frais qui roulerait toujours de jour se tromperait environ ${nb(route.nav.reduce((a, g) => a + M.risqueErreur(0, CALME, g.diff), 0), 1)} fois. Épuisé et de nuit, ce serait ${nb(M.risqueErreur(0.9, { nuit: 1 }, 1) / M.risqueErreur(0, CALME, 1), 1)} fois plus.`], ['erreurs', 'fatigue', 'conduite']);
  page('erreurs', 'L’équipage', 'Le risque de faute', 'Pourquoi un pilote sort de la route.', [
    'Dans des conditions parfaites, le pilote conduit proprement. Mais il ne connaît pas l’adhérence : il l’estime avant chaque virage. S’il la croit bien meilleure qu’elle n’est, il arrive trop vite, élargit et peut sortir. Rien n’est décidé à l’avance : l’erreur est une mauvaise lecture, la suite est de la physique.',
    { h: 'L’incertitude s’additionne' }, 'Plus les conditions sont dures, plus il se trompe. Toutes ces parts s’ajoutent.',
    { t: ['Condition', 'Incertitude ajoutée'], r: Object.values(ERREURS.parts).map((x) => [x.nom, pc(x.v, 1)]) },
    { h: 'L’allure fixe la marge' }, 'Une allure prudente garde de l’adhérence en réserve : il faut une grosse erreur pour sortir. En allure élevée, une petite erreur suffit.',
    { t: ['Allure', ...CAS.map(([n]) => n)], r: M.ALLURES.map((a, al) => [a.nom, ...CAS.map(([, e, c]) => RISQUES[M.niveauRisque(M.risqueSortie(REF, neuf(e), al, { ...CALME, ...c }))].nom)]) },
    { h: 'Ce que coûte une sortie' }, 'Du temps, des dégâts et parfois une crevaison, selon la violence du choc contre le talus. Après un tête-à-queue, l’équipage doit manœuvrer pour repartir dans le bon sens.',
    { n: 'Le bon pari : attaquer frais, au sec et de jour, puis lever le pied quand le risque affiché monte.' }], ['allures', 'fatigue', 'strategie', 'equipage']);
  page('fatigue', 'L’équipage', 'La fatigue', 'Elle ralentit et provoque des fautes.', [
    'Un pilote fatigué roule un peu moins vite, juge moins bien les virages et rate plus de bifurcations. C’est ce qui augmente le plus le risque de faute. La fatigue est la même pour tous et monte plus vite à allure élevée, sur chemin cassant, la nuit et par forte chaleur.',
    { h: 'Temps pour s’épuiser complètement' }, { t: ['Allure', 'De jour', 'De nuit'], r: M.ALLURES.map((a, al) => { const h = (nuit) => temps(3600 / heure({ al, c: { ...CALME, nuit } }).fatigue); return [a.nom, h(0), h(1)]; }) }, 'Sur un chemin moyen, par temps doux.',
    { h: 'Effet du repos' }, { t: ['Durée du repos', 'Fatigue effacée'], r: [REPOS.court, 40, REPOS.normal, 90, 120].map((m) => [temps(m * 60), pc(1 - Math.exp(-m / REPOS.constante))]) }, 'Les premières minutes sont les plus utiles. En mode automatique, l’équipage dort aussi pendant les réparations et répare pendant les repos, sans temps perdu en plus.'], ['bivouacs', 'equipage']);
  page('conduite', 'L’équipage', 'Comment roule le pilote', 'Trajectoires, freinages et dépassements.', [
    'Le pilote cherche la trajectoire la moins courbée : il entre à l’extérieur du virage, passe à la corde et ressort à l’extérieur. Il prévoit sa vitesse à l’avance, freine avant le virage, puis relâche le frein en braquant.',
    'Il contourne les dangers qui laissent un passage et ralentit pour les autres. En descente comme en montée, il garde de l’adhérence pour retenir ou pousser la voiture. Ses fautes viennent de ses erreurs de jugement.',
    { h: 'Pourquoi ralentit-il ?' }, 'La raison s’affiche en direct sous le nom de l’équipe.', { t: ['Message', 'Explication'], r: CAUSES.filter(Boolean).map((c) => [c.charAt(0).toUpperCase() + c.slice(1), CAUSE_CONSEIL[c]]) },
    { h: 'Dépassements' }, `Le pilote compare plusieurs trajectoires et choisit la plus rapide qui soit libre. Il double s’il a la place, la puissance et l’adhérence. Une voiture suivie de près finit par se ranger : après environ ${CEDER.fairplay} secondes en laissant passer, ou ${CEDER.defendre} secondes si tu demandes de défendre la position.`], ['physique', 'consignes', 'direct']);

  // ==== Le parcours ====
  page('sols', 'Le parcours', 'Les sols', 'Adhérence, pluie et usure.', [
    { t: ['Sol', 'Adhérence, sec', 'Adhérence, détrempé', 'Résistance', 'Usure des pneus', 'Crevaisons', 'Poussière'], r: SURFACES.map((s, i) => [s.nom, nb(mu(iPneu('mixte'), i), 2), nb(mu(iPneu('mixte'), i, 1), 2), pc(s.crr, 1), `× ${nb(s.wear, 2)}`, `× ${nb(s.punct, 2)}`, pc(s.dust)]) },
    'La résistance est la part du poids de la voiture qui la freine en permanence. Le sable est le plus coûteux en carburant.',
    { l: SURFACES.map((s, i) => [s.nom, `${signe(mu(1, i, 1) / mu(1, i) - 1).replace('=', 'aucun changement')} d’adhérence sous la pluie.`]) }], ['pneus', 'meteo']);
  page('regions', 'Le parcours', 'Les régions', `${BIOMES.length} types de région, chacun avec son chemin.`, [
    { t: ['Région', 'Sol principal', 'Autre sol', 'Largeur', 'État du chemin', 'Virages, rayon', 'Part ici'], r: BIOMES.map((b, i) => [b.nom, SURFACES[b.surf].nom, SURFACES[b.alt].nom, `${nb(b.hw * 2, 1)} m`, b.rough < 0.2 ? 'lisse' : b.rough < 0.35 ? 'moyen' : b.rough < 0.5 ? 'cassant' : 'très cassant', `${b.r[0]} à ${b.r[1]} m`, pc(terrains[i])]) },
    'La dernière colonne donne la part de chaque région dans le parcours actuel.'], ['sols', 'dangers']);
  page('dangers', 'Le parcours', 'Les dangers', 'Ce qui secoue, et comment le pilote passe.', [
    'Tout ce qui secoue la voiture est dessiné sur le chemin, avec le relief exact que rencontre la suspension.',
    { t: ['Danger', 'Où', 'Le pilote', 'Description', 'Nombre ici'], r: Object.entries(FORMES).map(([nom, F]) => [nom, liste(BIOMES.filter((_, i) => DANGERS[i].includes(nom)).map((b) => bas(b.nom))), F.cote ? 'contourne' : F.f === 'pont' ? 'passe au milieu' : 'ralentit et traverse', FORME_CONSEIL[F.f], String(route.dangers.filter((d) => d.type === nom).length)]) },
    { h: 'Bifurcations' }, 'À certains croisements, le copilote peut se tromper. La voiture perd alors le temps d’un demi-tour. Le risque baisse avec un équipage reposé, de jour et par temps clair.'], ['equipage', 'mecanique', 'incidents']);
  const vNuit = (o) => M.vLimite({ ...REF, nuit: o.nuit }, neuf(), NORMAL, MOYENNE, 0, 0, SURFACES.length - 1, 0, { ...CALME, nuit: 1 });
  page('meteo', 'Le parcours', 'Météo et nuit', 'Pluie, brouillard, vent de sable, chaleur et obscurité.', [
    `Le soleil se lève vers ${SOLEIL.lever} h et se couche vers ${SOLEIL.coucher} h, à l’heure locale du jeu, qui suit celle du départ.`,
    { l: [['Pluie', `elle réduit l’adhérence, surtout sur la terre, et la visibilité. Les masses de pluie avancent d’environ ${METEO.derive} km/h dans le sens de la course.`], ['Sol mouillé', `il sèche en gros en ${temps(METEO.sechage[1] * 3600)} au soleil et au vent, mais garde l’eau bien plus longtemps par une nuit calme, autour de ${temps(METEO.sechage[0] * 3600)}.`], ['Brouillard', 'il se forme la nuit et au petit matin, par vent faible, surtout en forêt, en montagne et dans les plaines. Le pilote voit mal : il ralentit et se trompe plus.'], ['Vent de sable', 'il se lève par vent fort sur sol sec, dans les régions désertiques. Il bouche la vue et encrasse le refroidissement.'], ['Chaleur', 'elle use davantage les pneus, le moteur et le pilote.'], ['Vent', 'il disperse la poussière laissée par les autres voitures.']] },
    { h: 'Ce que chaque temps change' }, { t: ['Temps', 'Effet sur la conduite'], r: TEMPS.map((x) => [x.nom, METEO_CONSEIL[x.id]]) },
    { h: 'Vitesse de pointe dans le brouillard ou le sable' }, { t: ['Épaisseur', 'Vitesse maximale'], r: [['Légère', 0.3], ['Moyenne', 0.6], ['Totale', 1]].map(([n, v]) => [n, kmh(M.vLimite(REF, neuf(), NORMAL, MOYENNE, 0, 0, SURFACES.length - 1, 0, { ...CALME, voile: v }))]) },
    { h: 'Lire la prévision' }, `Une prévision n’est jamais une certitude. À court terme, l’heure annoncée est bonne à ${temps(METEO.flou[0] * 3600)} près environ. Le flou grandit ensuite, jusqu’à ${temps(METEO.flouMax * 3600)}, et l’horaire annoncé peut se tromper d’autant. « Pluie possible » veut dire que plusieurs scénarios s’opposent. Reviens la consulter : elle se précise à mesure que la voiture approche.`,
    { h: 'Les outils' }, { l: [['Le radar', 'sur la frise, la ligne du milieu montre le temps à l’heure prévue de ton passage. Au-dessus, le temps si tu passais plus tôt ; au-dessous, plus tard.'], ['Le bulletin', 'il liste les passages difficiles, leur certitude, et dit si décaler ton passage permettrait de les éviter. S’arrêter pour laisser passer un orage ne vaut le coup que si l’équipage avait de toute façon besoin de repos ou de réparations.'], ['Consigne par mauvais temps', `le pilote peut baisser l’allure tout seul dès que le sol est détrempé ou que la vue se bouche. Au départ, le réglage est « ${REGLES_DEFAUT.meteo ? 'un cran de moins' : 'garder l’allure'} ».`], ['Pari sur les pneus', `${liste(Object.values(PARIS).map((x) => `« ${bas(x)} »`))}. C’est ce qui guide le choix des pneus aux arrêts.`]] },
    { h: 'Vitesse maximale de nuit' }, { t: ['Éclairage', 'Prix', 'Vitesse de nuit, allure normale'], r: OPTIONS.phares.choix.map((o) => [o.nom, `${o.cout} k€`, kmh(vNuit(o))]) }, 'La nuit limite la vitesse de pointe, pas l’adhérence : elle coûte surtout du temps sur les parties rapides.'], ['sols', 'pneus', 'consignes']);

  // ==== La stratégie ====
  page('strategie', 'La stratégie', 'Conseils de stratégie', 'Les idées qui font gagner du temps.', [
    { l: [['Regroupe les arrêts', 'réparations, pneus, essence et repos en une seule fois coûtent moins que plusieurs petits arrêts.'], ['Dors pendant les réparations', 'le repos et la mécanique se font en même temps : seul le plus long compte.'], ['Repose-toi la nuit', 'on roule moins vite, s’arrêter coûte donc moins cher.'], ['Attaque au bon moment', 'pilote frais, au sec, de jour et sur un chemin lisse. Le risque de chaque secteur est affiché dans « Préparer ».'], ['Lève le pied quand tout se cumule', 'nuit, pluie et fatigue ensemble multiplient les sorties de route.'], ['Surveille le ciel', 'un orage sur de la terre coûte cher. Regarde le radar : passer un peu plus tôt ou plus tard change parfois tout.'], ['Garde le bon pneu', 'prévois le stock selon les sols des étapes à venir, pas ceux de l’étape passée.'], ['Finis à fond', 'dans les derniers secteurs, la voiture n’a plus besoin d’être préservée.']] }], ['allures', 'meteo', 'ameliorer']);
  const refA = M.ALLURES[NORMAL];
  page('allures', 'La stratégie', 'Les allures', `${M.ALLURES.length} rythmes, de prudent à maximum.`, [
    { t: ['Allure', 'Vitesse en virage', 'Accélérateur', 'Sur chemin cassant', 'Usure des pneus', 'Dégâts, suspension', 'Fatigue'], r: M.ALLURES.map((a, al) => { const vr = Math.sqrt(a.grip / refA.grip), h = heure({ al, v: 25 * vr, u: a.grip * 0.65 }), h0 = heure({ u: refA.grip * 0.65 }), hs = heure({ al, v: 25 * (a.casse / refA.casse) }); return [a.nom, signe(vr - 1), pc(a.gaz), signe(a.casse / refA.casse - 1), signe(h.usure / h0.usure - 1), signe(hs.dmg.suspension / heure().dmg.suspension - 1), signe(h.fatigue / h0.fatigue - 1)]; }) },
    `Écarts par rapport à l’allure ${refA.nom.toLowerCase()}, par heure de conduite sur un chemin moyen.`, ...M.ALLURES.map((a) => ({ l: [[a.nom, bas(a.desc)]] })),
    'L’allure se règle secteur par secteur dans « Préparer », ou « Stratégie » pendant la course, et peut être changée à tout moment depuis « Direct ».'], ['erreurs', 'strategie', 'consignes']);
  const ex = (op, dmg = 0) => temps(M.dureeArret(REF, neuf({ dmg: { moteur: dmg } }), { litres: 0, pneu: -1, repos: 0, cible: { moteur: 0.08 }, ...op }).total);
  page('bivouacs', 'La stratégie', 'Les bivouacs', 'Le seul endroit pour réparer vite et changer de pneus.', [
    `Le parcours compte ${route.bivouacs.length} bivouacs. L’équipage s’y arrête si le plan le demande, ou si une consigne automatique l’exige.`,
    { h: 'Exemples de durée' }, { t: ['Opération', 'Durée totale'], r: [['Contrôle seul', ex({})], [`Plein de ${REF.res} litres`, ex({ litres: REF.res })], ['Changement de pneus', ex({ pneu: 1 })], [`Moteur abîmé à ${pc(0.5)}, remis en état`, ex({}, 0.5)], [`Repos de ${REPOS.normal} min`, ex({ repos: REPOS.normal })], ['Les deux dernières ensemble', ex({ repos: REPOS.normal }, 0.5)], ['Tout à la fois', ex({ litres: REF.res, pneu: 1, repos: REPOS.normal }, 0.5)]] }, `Un arrêt coûte au moins ${temps(SERVICE.base)}, plus le temps de freiner et de repartir.`,
    { n: 'Les pneus et les réparations se font l’un après l’autre, le repos se prend en même temps, et le ravitaillement s’ajoute.' }], ['consignes', 'fatigue', 'pneus']);
  const B = (k) => liste(CRANS[k].map(([v, n]) => `${bas(n)} (${v} %)`));
  page('consignes', 'La stratégie', 'Les consignes automatiques', 'Ce que l’équipage fait en ton absence.', [
    'Elles s’appliquent à tous les bivouacs réglés sur « auto », même quand tu n’es pas connecté.',
    { t: ['Consigne', 'Valeur de départ', 'Réglages possibles', 'Effet'], r: [['Changer les pneus', `${REGLES_DEFAUT.pneus} %`, B('pneus'), 'Usure à partir de laquelle le train est remplacé, ou plus tôt s’il ne tiendrait pas jusqu’au bivouac suivant.'], ['Réparer', `${REGLES_DEFAUT.reparer} %`, B('reparer'), 'Dégâts de l’organe le plus abîmé qui déclenchent les réparations.'], ['Se reposer', `${REGLES_DEFAUT.repos} %`, B('repos'), `Fatigue qui déclenche un repos de ${REPOS.normal} à ${REPOS.long} min, ou de ${REPOS.court} min près de l’arrivée.`], ['Arrêt d’urgence', `${REGLES_DEFAUT.urgence} %`, B('urgence'), 'Dégâts qui imposent une réparation immédiate au bord du chemin.']] },
    `Par mauvais temps, le pilote peut aussi lever le pied d’un ou deux crans, et le choix des pneus peut parier sur le sec, suivre la prévision ou se préparer à la pluie. Si l’équipage est déjà à l’arrêt et qu’un autre train en stock convient nettement mieux à la suite, il le monte.`,
    'Le carburant est calculé avec une marge pour atteindre le bivouac d’après si le réservoir le permet, sinon le suivant.',
    { h: 'Voiture plus rapide derrière' }, { l: [['Laisser passer vite', `le pilote se range après environ ${CEDER.fairplay} secondes.`], ['Défendre', `il garde sa trajectoire environ ${CEDER.defendre} secondes.`]] }], ['bivouacs', 'conduite']);
  const abime = Object.fromEntries(M.ORGANES.map((o) => [o.id, 0])); abime.moteur = REGLES_DEFAUT.urgence / 100;
  page('incidents', 'La stratégie', 'Les incidents', 'Combien de temps ils coûtent.', [
    { t: ['Incident', 'Temps perdu', 'Comment l’éviter'], r: [[INCIDENTS.crevaison.nom, temps(M.dureeIncident('crevaison', REF)), 'Pneus renforcés, pression haute, train changé à temps.'], ['Crevaison sans roue de secours', temps(M.dureeIncident('meche', REF)), 'Emporter des roues de secours.'], [`Réparation d’urgence, moteur à ${pc(abime.moteur)}`, temps(M.dureeIncident('mecanique', REF, { dmg: abime })), 'Réparer plus tôt, au bivouac.'], [INCIDENTS.panne.nom, temps(INCIDENTS.panne.base), `Faire le plein. L’assistance n’apporte que ${INCIDENTS.panne.litres} litres.`], ['Erreur de route', `${temps(INCIDENTS.erreur.base)} à ${temps(INCIDENTS.erreur.base + INCIDENTS.erreur.alea)}`, 'Un équipage reposé, surtout la nuit et par mauvais temps.'], ['Voiture plantée', temps(M.dureeIncident('enlise', REF)), 'Rare : l’équipage essaie d’abord de se dégager en manœuvrant.']] },
    `Durées moyennes avec l’équipement par défaut. Une réparation varie de ${pc(VARIATION.min)} à ${pc(VARIATION.min + VARIATION.alea)} du temps prévu. Un outillage complet réduit ces durées en route.`,
    { h: 'Arrêts que tu peux demander' }, `Depuis « Direct », tu peux ordonner une réparation au bord du chemin ou une pause de ${temps(INCIDENTS.repos.base)}.`], ['mecanique', 'equipement', 'bivouacs']);
  page('simulateur', 'La stratégie', 'Le simulateur', 'D’où vient le temps estimé.', [
    'Le temps affiché dans « Préparer » vient d’un calcul sur tout le parcours, avec les mêmes formules d’adhérence, d’usure et d’arrêt que la course.',
    'Il compte le coût moyen des fautes, des crevaisons et des erreurs de route. La réalité varie autour : plus l’allure est élevée, plus l’écart entre une bonne et une mauvaise course est grand. Il ne prévoit ni le trafic, ni la météo exacte. C’est pourquoi le jeu affiche une fourchette : la plupart des courses tombent dedans, pas toutes.',
    'Pendant la course, il repart de l’état réel de ta voiture : modifie le plan, et le temps d’arrivée est recalculé.'], ['strategie', 'consignes']);

  page('ameliorer', 'La stratégie', 'Trouver des améliorations', 'Relire son plan et peser les risques.', [
    'Dans « Préparer » et « Stratégie », le jeu relit ton plan après chaque changement. Pour chaque point faible, il essaie une solution avec le simulateur et te montre ce qu’elle change.',
    { l: [['Gaffe', 'la corriger fait gagner du temps ou évite une casse presque certaine, sans vraie contrepartie.'], ['À améliorer', 'un gain plus modeste, sans risque en plus.'], ['Choix à peser', 'moins de risque contre un peu de temps. Ce n’est pas une erreur : c’est ta façon de courir.']] },
    { h: 'Jouer autrement' }, 'Le jeu compare aussi de nombreuses stratégies à la tienne, rangées par famille : meilleures sans risque, plus audacieuses, plus sûres.',
    { h: 'Lire la balance' }, 'Deux jauges suffisent : le temps gagné ou perdu, et le risque en plus ou en moins. Le risque réunit les fautes de pilotage, les crevaisons, les erreurs de route, les pannes, et une voiture ou un pilote poussés à bout.',
    { n: 'Le conseiller voit la même prévision que toi. Si le temps tourne autrement, son meilleur conseil peut se révéler mauvais.' }], ['strategie', 'simulateur', 'jauges']);
  const borne = (k, v) => (k === 'temperature' ? `${v} °C` : ['gain'].includes(k) ? temps(v) : ['carburant', 'usure', 'fatigue', 'degats', 'pluie', 'confiance'].includes(k) ? pc(v) : k === 'rythme' ? signe(v) : k === 'autonomie' ? `${nb(v, 2)} fois le besoin` : nb(v, 1));
  page('jauges', 'La stratégie', 'Lire les jauges', 'Ce que veulent dire les mots affichés.', [
    'En course, l’équipage parle avec des mots plutôt qu’avec des pourcentages : une jauge courte et une appréciation. Ce qui compte est la tendance, pas la décimale. Voici ce que chaque mot recouvre exactement.',
    { t: ['Jauge', 'Du plus bas au plus haut'], r: Object.entries(ECHELLES).map(([k, E]) => [E.nom, E.crans.map(([v, n]) => (Number.isFinite(v) ? `${n} (jusqu’à ${borne(k, v)})` : `${n} (au-delà)`)).join(', ')]) },
    { h: 'Qualités de la voiture' }, 'Elles sont relatives : le cran le plus bas correspond à la pire voiture qu’on puisse monter, le plus haut à la meilleure.', { l: QUALITES.map((q) => [q.nom, `${q.aide}.`]) },
    { h: 'Traits d’un secteur' }, 'Virages, dangers, montées et état du chemin sont comparés à la moyenne du parcours en cours : le cran du milieu est cette moyenne.'], ['voitures', 'simulateur', 'ameliorer']);

  // ==== Suivre et organiser ====
  page('direct', 'Suivre et organiser', 'Suivre le direct', 'Lire l’écran et parler à l’équipage.', [
    { l: [['Classement', '« Au chrono » donne l’écart de temps de course avec le premier, départs décalés compensés. « En piste » donne l’ordre réel sur la route et le temps qui sépare chaque voiture de celle de devant. Touche une équipe pour la suivre, touche-la encore pour rendre la main à la réalisation.'], ['Caméras', 'la réalisation choisit seule les moments intéressants, ou tu prends la main.'], ['Bandeau', 'équipe suivie, position, vitesse, accélérateur, frein et raison du ralentissement.'], ['GPS', 'la route à venir de la voiture suivie, avec la prochaine difficulté et les concurrents proches. Touche l’échelle pour voir plus loin ou tout le parcours.'], ['Mon équipe', 'autonomie, pneus, fatigue, dégâts, météo des prochains secteurs et journal de bord. Tu peux y changer l’allure ou demander un arrêt.'], ['Message à tous', 'il s’affiche chez tous les joueurs connectés.']] }], ['conduite', 'allures']);
  page('organiser', 'Suivre et organiser', 'Organiser une course', 'Départ, essais et invitations.', [
    { l: [['Code organisateur', 'il s’affiche dans la fenêtre du serveur. Touche ton pseudo, puis saisis-le.'], ['Départ', `programmé à ${COURSE.heureDepart.replace(':', ' h ')} si rien n’est changé, ou donné à la main. Sans inscrit, il est repoussé au lendemain.`], ['Vitesse du temps', `pour les essais : ${liste(COURSE.vitesses.map((v) => `× ${v}`))}.`], ['Nouveau parcours', 'abandonne la course en cours et en crée une autre.'], ['Inviter', 'le lanceur du tunnel Cloudflare affiche un lien à envoyer aux amis.']] },
    { n: 'L’ordinateur du serveur doit rester allumé et ne pas se mettre en veille. Arrêter le serveur efface la course et les comptes.' }], ['deroulement']);
  return P;
}

/** Texte brut d'une page, pour la recherche et les tests. */
export function texte(p) {
  const b = (x) => (typeof x === 'string' ? x : [x.h, x.n, ...(x.l ?? []).flat(), ...(x.t ?? []), ...(x.r ?? []).flat(), ...(x.c ?? []).flat()].filter(Boolean).join(' '));
  return [p.titre, p.resume, ...p.blocs.map(b)].join(' ');
}
