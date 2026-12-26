// Agenda : les prochains moments qui comptent pour l'équipe, à l'heure de la montre du joueur. Des faits et des heures probables, aucun conseil.
import { h, heure, minutes } from '/util.js';
import { SOLEIL } from '/shared/regles.js';
import { bulletin } from '/shared/weather.js';
import { mot } from '/shared/echelles.js';
import { ouSecteurs } from '/shared/conseils.js';
import { previsions } from './secteur.js';

/** Heure de course (qui dépasse 24 le lendemain) convertie en date réelle. */
export function dateReelle(app, x) { return app.meta.phase === 'inscription' ? app.meta.departPrevu - app.decalage + (x - app.heureDepart()) * 3600e3 : Date.now() + ((x - app.heureCourse()) * 3600e3) / Math.max(1, app.meta.vitesse); }
const jourEtHeure = (t) => { const d = new Date(Math.round(t / 600e3) * 600e3), n = new Date(), j = Math.round((new Date(d).setHours(0, 0, 0, 0) - n.setHours(0, 0, 0, 0)) / 864e5); return `${j === 0 ? '' : j === 1 ? 'demain ' : `${d.toLocaleDateString('fr-FR', { weekday: 'long' })} `}${heure(d.getHours() + d.getMinutes() / 60)}`; };

/** Moments à venir, du plus proche au plus lointain : { x (heure de course), genre, titre, texte }. */
export function moments(app) {
  const est = app.estimation?.(); if (!est) return []; const R = app.route, hd = app.heureDepart(), avant = app.meta.phase === 'inscription', ici = avant ? hd : app.heureCourse(), s = avant ? 0 : app.moi.s, fin = hd + est.total / 3600, L = [];
  if (avant) L.push({ x: hd, genre: 'depart', titre: 'Départ', texte: `de ${R.depart}` });
  for (const b of R.bivouacs) if (b.s > s) { const a = est.arrets.find((q) => q.b === b.i); L.push({ x: a ? hd + a.t / 3600 : app.passage(b.secteur), genre: 'bivouac', titre: `Bivouac ${b.nom}`, texte: a ? `arrêt prévu, ${minutes(Math.max(300, Math.round(a.duree / 300) * 300))} environ` : 'sans arrêt prévu' }); }
  for (let j = 0; j < 4; j++) for (const [k, titre] of [['lever', 'Le jour se lève'], ['coucher', 'La nuit tombe']]) { const x = j * 24 + SOLEIL[k]; if (x > ici && x < fin) L.push({ x, genre: k, titre, texte: k === 'coucher' ? 'la vitesse dépend de ce que le pilote voit' : 'le pilote voit de nouveau loin' }); }
  const S = R.secteurs, k0 = avant ? 0 : Math.min(S.length - 1, Math.floor(s / S[0].s1) + 1); for (const e of bulletin(R, (i) => previsions(app, S[i]), k0)) L.push({ x: Math.max(ici, e.hp), genre: 'meteo', titre: `${e.T.nom} ${mot('pluie', e.risque)}`, texte: ouSecteurs(Array.from({ length: e.i1 - e.i0 + 1 }, (_, k) => e.i0 + k)).toLowerCase() });
  L.push({ x: fin, genre: 'arrivee', titre: 'Arrivée', texte: `à ${R.arrivee}` }); return L.sort((a, b) => a.x - b.x);
}
export function listeAgenda(app, L) {
  const ici = app.meta.phase === 'inscription' ? null : app.heureCourse();
  return h('ul.agenda', {}, L.map((m) => h(`li.${m.genre}`, {}, h('b', {}, jourEtHeure(dateReelle(app, m.x))), h('span', {}, h('b', {}, m.titre), h('span.muet', {}, `, ${m.texte}`)), ici !== null && h('span.muet.petit', {}, m.x - ici < 0.1 ? 'bientôt' : `dans ${minutes(Math.max(600, Math.round((m.x - ici) * 6) * 600) / Math.max(1, app.meta.vitesse))}`))));
}
