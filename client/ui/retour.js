// « Pendant ton absence » : ce qui a changé depuis la dernière visite. Des faits, aucun conseil.
import { h, duree, heure, minutes } from '/util.js';
import { moments, listeAgenda } from './agenda.js';
import { mot } from '/shared/echelles.js';

const TYPES = { decision: 'Décision', incident: 'Incident', arret: 'Arrêt', arrivee: 'Arrivée', depart: 'Départ' };
export function montrerRetour(app, m) {
  const d = document.getElementById('dialogue'); if (d.open || app.meta.phase === 'inscription') return;
  const { avant: a, apres: b } = m, place = (r) => (r === 0 ? '1er' : `${r + 1}e`), gain = a.rang - b.rang, bouge = (nom, e, x, y) => (mot(e, x) === mot(e, y) ? null : h('li', {}, h('b', {}, `${nom} : `), `${mot(e, x)}, puis ${mot(e, y)}`));
  const n = (t) => m.lignes.filter((l) => l.type === t).length, questions = app.moi?.dilemmes?.filter((x) => !x.choix).length ?? 0;
  d.replaceChildren(...[h('h2', {}, 'Pendant ton absence'), h('p.muet', {}, `${duree(b.T - a.T)} de course, ${Math.round((b.s - a.s) / 1000)} km parcourus.`),
    h('p', {}, h('b', {}, a.etat === 'attente' ? `Tu es ${place(b.rang)}.` : gain === 0 ? `Tu es toujours ${place(b.rang)}.` : `Tu étais ${place(a.rang)}, tu es ${place(b.rang)}.`), b.rang > 0 && b.ecart !== null ? ` La tête est à ${minutes(b.ecart)}${a.rang > 0 && a.ecart !== null ? `, contre ${minutes(a.ecart)} à ton départ` : ''}.` : ''),
    h('ul', {}, bouge('Pneus', 'usure', a.usure, b.usure), bouge('Pilote', 'fatigue', a.fatigue, b.fatigue), bouge('Mécanique', 'degats', a.dmg, b.dmg), bouge('Réservoir', 'carburant', a.fuel, b.fuel)),
    questions > 0 && h('p.avis', {}, questions > 1 ? `${questions} décisions t’attendent.` : 'Une décision t’attend.'),
    m.lignes.length ? h('div.journal.retour', {}, m.lignes.map((l) => h('div', { class: l.type }, h('span.muet', {}, `${heure(app.meta.heureDepart + l.t / 3600)} km ${l.km} `), h('b', {}, `${TYPES[l.type]} : `), l.txt))) : h('p.muet', {}, 'Rien de marquant : l’équipage a suivi le plan.'),
    m.total > m.lignes.length && h('p.petit.muet', {}, `Seuls les ${m.lignes.length} derniers événements sont montrés.`),
    ...((L) => (L.length ? [h('h3', { style: 'margin-top:14px' }, 'Ce qui arrive ensuite'), listeAgenda(app, L)] : []))(moments(app).slice(0, 3)),
    h('div.rang', { style: 'margin-top:16px' }, h('button.fort', { onclick: () => { d.close(); app.aller('preparer'); } }, 'Ouvrir la stratégie'), h('button', { onclick: () => d.close() }, 'Fermer'))].filter(Boolean));
  d.showModal();
}
