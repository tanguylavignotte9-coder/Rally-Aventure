// Salon : l'avant-course. Compte à rebours, équipes inscrites, messages et résultat de la course précédente.
import { h, duree, heure } from '/util.js';
import { COURSE } from '/shared/regles.js';
import { creerFil } from './fil.js';

export function creerSalon(app) {
  const gauche = h('div'), fil = creerFil(app, { seul: true }), compte = h('div.gros'); let el = null;
  const present = (j) => (app.presents ?? []).includes(j), point = (j) => present(j) && h('i.enligne', { role: 'img', 'aria-label': 'en ligne' });
  function rebours() { const r = (app.meta.departPrevu - Date.now() - app.decalage) / 1000, d = new Date(app.meta.departPrevu - app.decalage); compte.replaceChildren(r > 0 ? duree(r) : 'Imminent', h('span.muet.petit', {}, ` départ ${d.toLocaleDateString('fr-FR', { weekday: 'long' })} à ${heure(d.getHours() + d.getMinutes() / 60)}`)); }
  function rendre() {
    const m = app.meta, L = m.inscrits, autres = (app.presents ?? []).filter((j) => !L.some((i) => i.joueur === j)), D = m.derniere; rebours();
    gauche.replaceChildren(h('section.panneau', {}, h('h3', {}, 'Avant le départ'), compte, h('p', {}, m.inscription ? 'Ton équipe est inscrite. Tu peux tout modifier jusqu’au départ.' : 'Tu n’es pas encore inscrit à cette course.'), h('button', { type: 'button', class: m.inscription ? '' : 'fort', onclick: () => app.aller('preparer') }, m.inscription ? 'Revoir ma préparation' : 'Préparer ma course')),
      h('section.panneau', {}, h('h3', {}, L.length ? `${L.length} équipe${L.length > 1 ? 's' : ''} de joueurs` : 'Aucune équipe de joueur pour l’instant'), h('ul.presents', {}, L.map((i) => h('li', {}, h('i', { style: `background:${i.couleur}` }), h('span', {}, h('b', {}, i.equipe), i.equipe !== i.joueur && h('span.muet', {}, ` ${i.joueur}`)), point(i.joueur)))), autres.length > 0 && h('p.petit', {}, 'Présents, pas encore inscrits : ', autres.join(', ')), h('p.petit.muet', {}, `${COURSE.bots} équipes gérées par l’ordinateur complètent la grille.`)),
      D ? h('section.panneau', {}, h('h3', {}, 'La course précédente'), h('p.muet.petit', {}, `${D.depart} → ${D.arrivee}`), h('ol.dernier', {}, D.classement.map((c) => h('li', { value: String(c.place), class: c.joueur ? 'joueur' : '' }, h('b', {}, c.nom), h('span.muet', {}, ` ${c.fin === null ? 'non classé' : duree(c.fin)}`))))) : '');
  }
  setInterval(() => el?.isConnected && app.vue === 'course' && rebours(), 5000);
  app.on('presents', () => el?.isConnected && app.vue === 'course' && rendre());
  el = h('div.salon', {}, gauche, h('section.panneau.parle', {}, h('h3', {}, 'Messages'), fil.el));
  return { el, montrer() { rendre(); fil.rendre(); } };
}
