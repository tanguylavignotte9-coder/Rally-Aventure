// Cartes de dilemme : l'équipage demande au stratège de trancher. Mêmes cartes dans Direct et dans Stratégie.
import { h, minutes } from '/util.js';
import { fiche } from '/shared/catalog.js';
import { exposer } from '/shared/dilemmes.js';

/** Dilemmes en cours, prêts à afficher. */
export function cartesDilemmes(app) {
  const m = app.moi, setup = app.meta.inscription?.setup, plan = app.meta.plan ?? app.meta.inscription?.plan; if (!m?.dilemmes?.length || !setup || !plan || m.etat === 'fini') return [];
  return m.dilemmes.map((d) => {
    const x = exposer(d, { route: app.route, f: fiche(setup), e: m.e, s: m.s, plan, nom: (id) => app.meta.cars[id]?.nom ?? 'Un concurrent' }), reste = d.fin && !d.choix ? Math.max(0, d.fin - app.T) : null;
    return h('article.dilemme' + (d.choix ? '.tranche' : ''), {}, h('h4', {}, x.titre), h('p', {}, x.situation),
      h('div.options', {}, x.options.map((o) => h('button.option', { type: 'button', 'aria-pressed': d.choix === o.id, onclick: () => app.envoyer({ t: 'ordre', type: 'choix', genre: d.genre, choix: o.id }) }, h('b', {}, o.nom), h('span.pour', {}, o.pour), h('span.contre', {}, o.contre)))),
      h('p.petit.muet', {}, d.choix ? `${d.auto ? 'Choix fait par ta consigne' : 'C’est ta décision'}. Tu peux encore changer d’avis.` : reste !== null ? `Sans réponse, ta consigne décidera dans ${minutes(Math.max(60, reste))}.` : 'Sans réponse avant le bivouac, l’équipage suit le plan.'));
  });
}
/** Clé qui change seulement quand il faut redessiner les cartes. */
export const cleDilemmes = (app) => JSON.stringify([app.moi?.dilemmes, app.moi?.e.avarie, Math.floor((app.T || 0) / 60)]);
export const enAttente = (app) => !!app.moi?.dilemmes?.some((d) => !d.choix);
