// Bilan de fin de course : l'estimation du départ face à la réalité, et face aux autres. Le jeu montre, le joueur conclut.
import { h, s, duree, heure, minutes } from '/util.js';

const place = (r) => (r === 0 ? '1er' : `${r + 1}e`);
const min = (t) => minutes(Math.max(60, Math.abs(t))), ecartMin = (t) => (Math.abs(t) < 60 ? 'à la minute près' : `${min(t)} ${t > 0 ? 'de plus' : 'de moins'}`);
const court = (t) => (t === null || t === undefined ? '–' : t < 30 ? '0' : t < 3600 ? `${Math.max(1, Math.round(t / 60))} min` : duree(t));

/** Barres autour de zéro : temps de chaque secteur, comparé à une référence. Vers le haut, plus lent. */
function barres(app, B, cle) {
  const L = B.secteurs.map((q) => q.reel - q[cle]), m = Math.max(600, ...L.map(Math.abs)), ref = cle === 'prevu' ? 'l’estimation' : B.premier;
  return h('div.barres', { role: 'img', 'aria-label': `Écart avec ${ref}, secteur par secteur. Le détail est dans le tableau.` }, h('span.haut.petit.muet', {}, `+${min(m)}`), h('span.basse.petit.muet', {}, `−${min(m)}`),
    L.map((d, k) => h('div.col', { tabindex: '0', bulle: `Secteur ${k + 1}, ${app.route.secteurs[k].nom}\nTon temps : ${court(B.secteurs[k].reel)}\nPour ${ref} : ${court(B.secteurs[k][cle])}\n${ecartMin(d)}` }, h(d > 0 ? 'i.plus' : 'i.moins', { style: `height:${(50 * Math.abs(d)) / m}%` }))));
}
/** Place après chaque secteur. */
function courbePlace(app, B) {
  const n = B.secteurs.length, N = B.partants - 1 || 1, y = (r) => 6 + (88 * r) / N, x = (k) => (100 * (k + 0.5)) / n, d = B.secteurs.map((q, k) => `${k ? 'L' : 'M'}${x(k)} ${y(q.place)}`).join('');
  return h('div.barres.places', { role: 'img', 'aria-label': 'Ta place après chaque secteur. Le détail est dans le tableau.' }, h('span.haut.petit.muet', {}, '1er'), h('span.basse.petit.muet', {}, `${B.partants}e`),
    s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, s('path', { d, fill: 'none', stroke: '#3987e5', 'stroke-width': 2, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' })),
    B.secteurs.map((q, k) => h('div.col', { tabindex: '0', bulle: `Après le secteur ${k + 1} : ${place(q.place)}` }, h('b.rond', { style: `top:${y(q.place)}%` }))));
}
const tableau = (tetes, lignes) => h('div.tablewrap', {}, h('table', {}, h('thead', {}, h('tr', {}, tetes.map((t) => h('th', {}, t)))), h('tbody', {}, lignes.map((l) => h('tr', {}, l.map((c) => h('td', {}, c)))))));

export function vueBilan(app) {
  const B = app.bilan, d = B.total - B.prevu.total, dans = B.total >= B.prevu.min && B.total <= B.prevu.max, premier = B.place === 0, chance = B.chance.reduce((a, x) => a + x.temps, 0), cent = (x) => `${Math.round(x * 20) * 5} %`;
  const bloc = (titre, ...c) => h('section.panneau', {}, h('h3', {}, titre), ...c), depart = app.meta.heureDepart;
  return h('div.bilan', {}, h('header.entete', {}, h('div', {}, h('h1', {}, `Tu termines ${place(B.place)}`), h('p.muet', {}, `${B.complet ? `${B.partants} équipes à l’arrivée.` : `${B.arrives} équipes arrivées sur ${B.partants} : ce bilan se complète à chaque arrivée.`} ${premier ? '' : `${B.premier} gagne avec ${court(B.ecart)} d’avance sur toi.`}`)), h('div.rang', {}, h('button', { onclick: () => app.aller('direct') }, 'Voir le direct'), h('button', { onclick: () => app.wiki('bilan') }, 'En savoir plus'))),
    bloc('Prévu et réel', h('div.stats.quatre', {}, [['Temps de course', duree(B.total)], ['Estimé au départ', duree(B.prevu.total)], ['Arrêts au bivouac', `${B.arrets}, ${B.prevu.arrets} prévus`], ['Sorties de route', `${B.sorties}, environ ${Math.round(B.prevu.sorties)} prévues`]].map(([n, v]) => h('div', {}, h('span', {}, n), h('b', {}, v)))),
      h('p', {}, `Face à l’estimation du départ : ${ecartMin(d)}. ${dans ? 'Ton temps est dans la fourchette annoncée.' : `La fourchette annoncée allait de ${duree(B.prevu.min)} à ${duree(B.prevu.max)}.`}`), h('p.muet.petit', {}, `Sol mouillé : environ ${cent(B.mouille.reel)} du parcours, ${cent(B.mouille.prevu)} selon la prévision du départ. ${B.doubles} dépassement${B.doubles > 1 ? 's' : ''} en piste, ${B.tetes} tête${B.tetes > 1 ? 's' : ''}-à-queue.`)),
    bloc('Secteur par secteur, face à l’estimation', h('p.muet.petit', {}, h('i.pastille-c.plus'), ' plus lent que prévu ', h('i.pastille-c.moins'), ' plus rapide que prévu. Arrêts compris.'), barres(app, B, 'prevu')),
    !premier && bloc(`Secteur par secteur, face à ${B.premier}`, h('p.muet.petit', {}, h('i.pastille-c.plus'), ' temps perdu ', h('i.pastille-c.moins'), ' temps repris.'), barres(app, B, 'premier')),
    bloc('Ta place au fil de la course', courbePlace(app, B)),
    bloc('Où est passé ton temps', tableau(['', 'Toi', 'Estimé', 'Moyenne des autres', ...(premier ? [] : ['Vainqueur'])], B.postes.map((p) => [p.nom, h('b', {}, court(p.moi)), court(p.prevu), court(p.autres), ...(premier ? [] : [court(p.premier)])]))),
    bloc('La part du hasard', h('p.muet', {}, 'Tes choix, l’état de la voiture et le chemin fixent un risque. Voici ce qu’il donne en moyenne, et ce qui est arrivé.'), tableau(['', 'Arrivé', 'En moyenne', 'Effet du hasard'], B.chance.map((x) => [x.nom, h('b', {}, String(x.eu)), x.attendu < 0.5 ? 'moins d’un' : `environ ${Math.round(x.attendu)}`, Math.abs(x.temps) < 60 ? 'presque rien' : `environ ${min(x.temps)} ${x.temps > 0 ? 'perdues' : 'gagnées'}`])),
      h('p', {}, Math.abs(chance) < 180 ? 'Au total, le hasard n’a presque rien changé.' : `Au total, le hasard t’a ${chance > 0 ? 'coûté' : 'rapporté'} environ ${min(chance)}.`), h('p.muet.petit', {}, 'La météo, les rivaux et les fautes de pilotage ont aussi leur part de hasard, qui n’est pas comptée ici.')),
    bloc('Les décisions', B.decisions.length ? h('div.journal.retour', {}, B.decisions.map((x) => h('div', {}, h('span.muet', {}, `${heure(depart + x.t / 3600)} km ${x.km} `), x.txt))) : h('p.muet', {}, 'Aucune décision à prendre pendant cette course.')),
    h('details.panneau', {}, h('summary', {}, 'Tableau des secteurs'), tableau(['Secteur', 'Ton temps', 'Estimé', B.premier, 'Place'], B.secteurs.map((q, k) => [`${k + 1}. ${app.route.secteurs[k].nom}`, court(q.reel), court(q.prevu), court(q.premier), place(q.place)]))));
}
