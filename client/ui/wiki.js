// Wiki : affiche les pages de shared/wiki.js, redessinées à chaque ouverture à partir des règles du jeu.
import { h } from '/util.js';
import { pages, texte } from '/shared/wiki.js';

const simple = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function vueWiki(el, app) {
  let P = [], id = 'debuter', filtre = '';
  const cherche = h('input', { type: 'search', placeholder: 'Chercher : sable, repos, crevaison…', 'aria-label': 'Chercher dans le wiki', oninput: (e) => { filtre = simple(e.target.value.trim()); sommaire(); } });
  const menu = h('nav', { 'aria-label': 'Pages du wiki' }), choix = h('select', { 'aria-label': 'Page du wiki', onchange: (e) => ouvrir(e.target.value) }), corps = h('article');
  el.append(h('div.large.wiki', {}, h('aside', {}, cherche, choix, menu), corps));

  function ouvrir(x, haut = true) { id = P.some((p) => p.id === x) ? x : P[0].id; sommaire(); dessiner(); if (haut) el.scrollTop = 0; }
  function sommaire() {
    const mots = filtre.split(/\s+/).filter(Boolean), L = P.filter((p) => mots.every((m) => p.cherche.includes(m))), G = [...new Set(L.map((p) => p.groupe))];
    menu.replaceChildren(...G.flatMap((g) => [h('h3', {}, g), ...L.filter((p) => p.groupe === g).map((p) => h('button', { 'aria-current': p.id === id ? 'page' : 'false', onclick: () => ouvrir(p.id) }, p.titre))]));
    if (!L.length) menu.append(h('p.muet', { role: 'status' }, 'Aucune page ne contient ces mots.'));
    menu.classList.toggle('cherche', !!filtre);
    choix.replaceChildren(...[...new Set(P.map((p) => p.groupe))].map((g) => h('optgroup', { label: g }, P.filter((p) => p.groupe === g).map((p) => h('option', { value: p.id, selected: p.id === id }, p.titre)))));
  }
  function tableau({ t, r, max }) {
    const nombre = (x) => parseFloat(String(x).replace(',', '.')), haut = max ? t.map((_, k) => (k ? Math.max(...r.map((l) => nombre(l[k]))) : NaN)) : [], prix = t.indexOf('Prix');
    const chiffre = (x) => /^[×+−=\d]/.test(x) && x.length < 22;
    return h('div.tablewrap', { tabindex: '0', role: 'region', 'aria-label': t.join(', ') }, h('table', {}, h('thead', {}, h('tr', {}, t.map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, r.map((l) => h('tr', {}, l.map((x, k) => (k === 0 ? h('th', { scope: 'row' }, x) : h('td' + (chiffre(x) ? '.nombre' : '') + (k !== prix && nombre(x) === haut[k] ? '.haut' : ''), {}, x))))))));
  }
  const fin = (s) => s.replace(/« /g, '«\u00a0').replace(/ ([»:;!?%])/g, '\u00a0$1'); // pas de ponctuation seule en début de ligne
  function bloc(b) {
    if (typeof b === 'string') return h('p', {}, fin(b));
    if (b.h) return h('h2', {}, b.h);
    if (b.n) return h('p.retenir', {}, fin(b.n));
    if (b.c) return h('div.chiffres', {}, b.c.map(([v, n]) => h('div', {}, h('b', {}, v), h('span.muet', {}, n))));
    if (b.t) return tableau(b);
    return h(b.num ? 'ol' : 'ul', {}, b.l.map(([a, x]) => h('li', {}, h('b', {}, a), '\u00a0: ', fin(x))));
  }
  function dessiner() {
    const p = P.find((q) => q.id === id), i = P.indexOf(p);
    corps.replaceChildren(h('h1', {}, p.titre), h('p.muet', {}, p.resume), ...p.blocs.map(bloc),
      p.voir.length ? h('div.rang.voir', {}, h('span.muet', {}, 'Voir aussi'), p.voir.map((v) => h('button', { onclick: () => ouvrir(v) }, P.find((q) => q.id === v).titre))) : '',
      h('div.rang.voir', {}, i > 0 && h('button.discret', { onclick: () => ouvrir(P[i - 1].id) }, `← ${P[i - 1].titre}`), i < P.length - 1 && h('button.discret.pousse', { onclick: () => ouvrir(P[i + 1].id) }, `${P[i + 1].titre} →`)),
      h('p.petit.muet', {}, 'Les chiffres de ce wiki sont lus dans les règles du jeu au moment où tu ouvres la page.'));
  }
  function relire() { P = pages({ route: app.route, meta: app.meta }); for (const p of P) p.cherche = simple(texte(p)); ouvrir(id, false); }
  app.wiki = (x) => { id = x; filtre = ''; cherche.value = ''; app.aller('wiki'); el.scrollTop = 0; };
  app.on('course', () => { if (app.vue === 'wiki') relire(); });
  return { montrer: relire };
}
