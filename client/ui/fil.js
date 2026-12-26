// Fil de la course et messages : la même liste dans Direct et avant le départ, pour tous ceux qui ont un compte.
import { h, heure } from '/util.js';

const FILTRES = [['tout', 'Tout'], ['moi', 'Mon équipe'], ['chat', 'Messages']], GARDE = 300;
export const phraseFil = (e) => `${e.qui ? e.qui + (e.type === 'chat' ? ' : ' : ' ') : ''}${e.txt}`;
/** Heure d'un événement : celle de la course, ou celle de la montre pour un message. */
export const quand = (app, e) => { if (e.type !== 'chat') return heure(app.meta.heureDepart + e.t / 3600); const d = new Date(e.quand - app.decalage); return heure(d.getHours() + d.getMinutes() / 60); };

/** seul : n'affiche que les messages, sans filtres. */
export function creerFil(app, { seul = false } = {}) {
  let filtre = seul ? 'chat' : 'tout';
  const passe = (e) => (filtre === 'chat' ? e.type === 'chat' : filtre === 'moi' ? app.meta.monId !== null && (e.id === app.meta.monId || e.autre === app.meta.monId) : e.type !== 'info');
  const liste = h('div.lignes', { tabindex: '0', role: 'log', 'aria-label': seul ? 'Messages' : 'Fil de la course' }), boutons = h('div.segment', { role: 'group', 'aria-label': 'Ce que montre le fil' });
  const champ = h('input', { placeholder: 'Message à tous', 'aria-label': 'Message à tous', maxlength: '200', enterkeyhint: 'send' });
  const saisie = h('form', { onsubmit: (ev) => { ev.preventDefault(); const txt = champ.value.trim(); if (txt) { app.envoyer({ t: 'chat', txt }); champ.value = ''; } } }, champ, h('button', { type: 'submit' }, 'Envoyer'));
  const el = h('div.messages', {}, seul ? '' : boutons, liste, saisie);
  const ligne = (e) => h('div', { class: e.type }, h('span.muet', {}, `${quand(app, e)} `), e.type === 'chat' ? [h('b', {}, e.qui), ` ${e.txt}`] : phraseFil(e));
  const enBas = () => { liste.scrollTop = liste.scrollHeight; };
  function rendre() {
    boutons.replaceChildren(...FILTRES.filter(([k]) => k !== 'moi' || app.meta.monId !== null).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': k === filtre, onclick: () => { filtre = k; rendre(); } }, n)));
    const L = app.meta.fil.filter(passe).slice(-GARDE); liste.replaceChildren(...(L.length ? L.map(ligne) : [h('p.muet', {}, filtre === 'chat' ? 'Aucun message pour l’instant.' : 'Rien pour l’instant.')])); app.nonLus = 0; enBas();
  }
  app.on('evt', (e) => { if (!el.offsetParent || !passe(e)) return; const bas = liste.scrollHeight - liste.scrollTop - liste.clientHeight < 40; liste.querySelector('p')?.remove(); liste.append(ligne(e)); if (liste.children.length > GARDE) liste.firstChild.remove(); if (bas) enBas(); });
  app.on('course', () => el.offsetParent && rendre());
  return { el, rendre };
}
