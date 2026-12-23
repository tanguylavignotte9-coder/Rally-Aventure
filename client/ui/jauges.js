// Jauges en mots : une position sur une échelle courte plutôt qu'un pourcentage. Les échelles sont dans shared/echelles.js.
import { h, minutes } from '/util.js';
import { ECHELLES, cran, mot } from '/shared/echelles.js';

/** n crans allumés sur max. ton : 'neutre' | 'bon' | 'moyen' | 'mauvais'. */
export const crans = (n, max = 5, ton = 'neutre') => h(`span.crans.${ton}`, { 'aria-hidden': 'true' }, Array.from({ length: max }, (_, i) => h(i < n ? 'i.plein' : 'i')));
/** Ligne « nom, crans, mot ». */
export const niveau = (nom, n, texte, { max = 5, ton = 'neutre', aide } = {}) => h('div.niveau', { bulle: aide }, h('span', {}, nom), crans(n, max, ton), h('span.mot', {}, texte));
const TONS = ['bon', 'bon', 'neutre', 'moyen', 'mauvais'];
/** Ligne tirée d'une échelle du jeu. Rouge du mauvais côté : en haut en général, en bas pour les échelles inversées (carburant). */
export function echelle(k, v, { nom = ECHELLES[k].nom, aide } = {}) {
  const E = ECHELLES[k], N = E.crans.length, c = cran(k, v), mal = E.inverse ? N - 1 - c : c; return niveau(nom, c + 1, mot(k, v), { max: N, ton: TONS[Math.round((mal / (N - 1)) * 4)], aide });
}
export const tendance = (t) => h(`span.tend.${t.bon ? 'bon' : 'mauvais'}`, {}, `${t.nom} ${(t.sens > 0 ? '▲' : '▼').repeat(t.fort ? 2 : 1)}`);
/** Ce qu'un choix change : temps et risque, en crans et en mots. */
export function balance({ gain, risque }) {
  const maj = (x) => x[0].toUpperCase() + x.slice(1), L = (k, v, seuil, mieux, moins, rien) => { const a = Math.abs(v), ton = a < seuil ? 'neutre' : v > 0 ? 'bon' : 'mauvais'; return h(`span.${ton}`, {}, crans(a < seuil ? 0 : cran(k, a) + 1, 5, ton), a < seuil ? rien : maj(`${mot(k, a)} ${v > 0 ? mieux : moins}`)); };
  return h('div.balance', { bulle: `Environ ${minutes(Math.abs(gain))} ${gain > 0 ? 'de gagné' : 'de perdu'}, d’après le simulateur` }, L('gain', gain, 60, 'plus rapide', 'plus lent', 'Aussi rapide'), L('danger', -risque, 0.35, 'moins risqué', 'plus risqué', 'Aussi sûr'));
}
