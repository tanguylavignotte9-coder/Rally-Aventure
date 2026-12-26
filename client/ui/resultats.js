// Récit de la course (temps forts) et résultats communs à tous, joueurs comme spectateurs.
import { h, duree, minutes, heure, ecart, toast } from '/util.js';
import { INCIDENTS } from '/shared/regles.js';
import { SECTEURS_PAR_ETAPE } from '/shared/route.js';
import { lieuEtape } from './secteur.js';

const GENRES = { depart: 'Départ', tete: 'En tête', etape: 'Étape', duel: 'Duel', incident: 'Coup dur', meteo: 'Ciel', arrivee: 'Arrivée' }, rang = (k) => (k === 0 ? '1er' : `${k + 1}e`);

/** Temps forts, étape par étape. En course, le plus récent d'abord ; à la fin, dans l'ordre du récit. */
const plies = new Map(); // étape → ouverte ou non, quand le joueur a choisi
export function tempsForts(app) {
  const F = app.suivi?.faits ?? [], R = app.route, fini = app.meta.phase === 'fin', G = [], l = R.secteurs[0].s1; if (!F.length) return h('p.muet', {}, 'Le récit commence au départ.');
  let e = 0; for (const f of F) { e = Math.max(e, Math.min(R.bivouacs.length, Math.floor(Math.min(f.s, R.total - 1) / l / SECTEURS_PAR_ETAPE))); if (G.at(-1)?.e !== e) G.push({ e, L: [] }); G.at(-1).L.push(f); } if (!fini) { G.reverse(); for (const g of G) g.L.reverse(); }
  const nom = (id) => app.meta.cars[id]?.nom ?? '';
  return h('div.recit', {}, G.map((g, n) => h('details.pli', { open: plies.get(`${app.meta.seed} ${g.e}`) ?? n === 0 }, h('summary', { onclick: (ev) => plies.set(`${app.meta.seed} ${g.e}`, !ev.currentTarget.parentElement.open) }, h('b', {}, `Étape ${g.e + 1} : ${lieuEtape(R, g.e - 1)} → ${lieuEtape(R, g.e)}`), h('span.muet.petit', {}, `${g.L.length} temps fort${g.L.length > 1 ? 's' : ''}`)), h('ul', {}, g.L.map((f) => h(`li.f-${f.genre}`, {}, h('span.muet', {}, heure(app.meta.heureDepart + f.t / 3600)), h('span', {}, h('b.genre', {}, GENRES[f.genre]), ' ', f.id !== null && h('b', { class: f.id === app.meta.monId ? 'moi' : '' }, `${nom(f.id)} `), f.txt), f.s > 0 ? h('button.discret.petit', { type: 'button', onclick: () => app.voirSecteur(Math.min(R.secteurs.length - 1, Math.floor(f.s / l))), 'aria-label': `Voir l’endroit, km ${Math.round(f.s / 1000)}` }, `km ${Math.round(f.s / 1000)}`) : ''))))));
}
/** Faits marquants calculés sur ce que tout le monde a vu. */
function marquants(app) {
  const L = app.live.cl, A = app.suivi?.cars ?? [], nom = (id) => app.meta.cars[id].nom, out = [], max = (f) => [...L].sort((a, b) => f(b) - f(a))[0];
  const d = max((r) => r.dbl), v = max((r) => r.vm), p = max((r) => -r.arr); if (d.dbl) out.push(['Le plus de dépassements', nom(d.id), String(d.dbl)]); out.push(['La plus grande vitesse', nom(v.id), `${v.vm} km/h`], ['Le moins de temps à l’arrêt', nom(p.id), duree(p.arr)]);
  const n = Math.max(0, ...A.map((c) => c.c.length)), remonte = A.map((c) => ({ id: c.id, g: Math.max(0, ...Array.from({ length: n }, (_, k) => (c.c[k] === undefined || k < n * 0.1 ? 0 : A.filter((o) => o.c[k] < c.c[k]).length))) - L.findIndex((r) => r.id === c.id) })).sort((a, b) => b.g - a.g)[0]; if (remonte?.g > 1) out.push(['La plus belle remontée', nom(remonte.id), `${remonte.g} places`]);
  const h1 = A.flatMap((c) => c.h.filter((x) => x.g !== 'bivouac').map((x) => ({ ...x, id: c.id }))).sort((a, b) => b.d - a.d)[0]; if (h1) out.push(['Le plus long arrêt imprévu', nom(h1.id), `${INCIDENTS[h1.g].nom.toLowerCase()}, ${minutes(h1.d)}`]);
  const E = (app.suivi?.faits ?? []).filter((f) => f.genre === 'etape'), W = new Map(); for (const f of E) W.set(f.id, (W.get(f.id) ?? 0) + 1); const w = [...W].sort((a, b) => b[1] - a[1])[0]; if (w) out.push(['Le plus d’étapes gagnées', nom(w[0]), `${w[1]} sur ${E.length}`]);
  return out;
}
export function resultats(app) {
  const L = app.live.cl, v = (r) => app.meta.cars[r.id], amis = L.map((r, k) => ({ r, k })).filter((x) => v(x.r).joueur), A = new Map((app.suivi?.cars ?? []).map((c) => [c.id, c])), biv = (r) => (A.get(r.id)?.h ?? []).filter((x) => x.g === 'bivouac').length, autres = (r) => (A.get(r.id)?.h ?? []).length - biv(r);
  const partager = async () => { const t = [`Rally-Aventure, ${app.route.depart} → ${app.route.arrivee}`, ...L.map((r, k) => ({ r, k })).filter(({ r, k }) => k < 3 || v(r).joueur).map(({ r, k }) => `${rang(k)} : ${v(r).nom}, ${duree(r.fin)}`)].join('\n'); try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Résultats copiés.'); } } catch (e) { if (e.name !== 'AbortError') toast('Ce navigateur n’a pas pu partager les résultats.', 'erreur'); } };
  return [h('ol.podium', {}, L.slice(0, 3).map((r, k) => h('li', { style: `--c:${v(r).couleur}` }, h('span.muet', {}, rang(k)), h('b', {}, v(r).nom), h('span.muet.petit', {}, v(r).joueur && v(r).joueur !== v(r).nom ? `${v(r).joueur}, ` : '', v(r).modele), h('span', {}, !k ? duree(r.fin) : r.e < 60 ? `+${r.e.toFixed(1).replace('.', ',')} s` : ecart(r.e))))),
    h('div.rang', {}, app.bilan && h('button.fort', { type: 'button', onclick: () => app.aller('preparer') }, 'Mon bilan'), h('button', { type: 'button', onclick: partager }, 'Partager les résultats')),
    h('div.duo', {}, h('section.panneau', {}, h('h3', {}, 'Faits marquants'), h('dl.marquants', {}, marquants(app).map(([t, n, x]) => h('div', {}, h('dt.muet', {}, t), h('dd', {}, h('b', {}, n), ` ${x}`))))),
      amis.length > 1 && h('section.panneau', {}, h('h3', {}, 'Entre amis'), h('div.tablewrap', {}, h('table', {}, h('thead', {}, h('tr', {}, ['Équipe', 'Place', 'Temps', 'Bivouacs', 'Autres arrêts', 'À l’arrêt', 'Dépassements'].map((t) => h('th', {}, t)))), h('tbody', {}, amis.map(({ r, k }) => h('tr', {}, [h('b', {}, v(r).nom), rang(k), duree(r.fin), String(biv(r)), String(autres(r)), duree(r.arr), String(r.dbl)].map((c) => h('td', {}, c)))))))))];
}
