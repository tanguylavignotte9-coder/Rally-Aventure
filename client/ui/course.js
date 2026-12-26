// Vue « Course » (« Salon » avant le départ, « Résultats » à la fin) : l'évolution des écarts et une fiche par équipe. Rien que ce que tout le monde peut voir depuis le bord du chemin.
import { h, s, duree, minutes, heure, ecart as ecartFin, montrerBulle, cacherBulle } from '/util.js';
import { creerSalon } from './salon.js';
import { tempsForts, resultats } from './resultats.js';
import { PNEUS } from '/shared/catalog.js';
import { INCIDENTS, COURSE } from '/shared/regles.js';

const FUMEE = ['', 'vapeur sous le capot', 'fumée grise', 'fumée noire'], TOLE = ['', 'tôle froissée', 'tôle abîmée', 'carrosserie très abîmée'], MOI = '#ffc531', VISE = '#3987e5';
const ecart = (e) => (e >= 0.05 && e < 60 ? `+0:${String(Math.round(e) % 60).padStart(2, '0')}` : ecartFin(e));
const rang = (k) => (k === 0 ? '1er' : `${k + 1}e`), duVoisin = (t) => (Math.abs(t) < 60 ? 'moins d’une minute' : Math.abs(t) < 90 ? '1 min' : minutes(Math.abs(t)));

export function vueCourse(el, app) {
  let mode = 'tete', vise = null, lignes = [], cle = ''; const v = (id) => app.meta.cars[id], graph = h('div.panneau.graph'), choix = h('div.segment'), liste = h('div.equipes'), titre = h('header.entete');
  const salon = creerSalon(app), final = h('div.final'), recit = h('div'), course = h('div.large.course', {}, titre, final, h('section', {}, h('h2', {}, 'Les temps forts'), recit), h('section', {}, h('div.rang', { style: 'margin-bottom:10px' }, h('h2', {}, 'L’évolution des écarts'), h('div.pousse', {}, choix)), graph), h('section', {}, h('h2', {}, 'Les équipes'), h('p.muet.petit', {}, 'Touche une équipe pour voir sa course et mettre sa courbe en valeur.'), liste)); el.append(h('div.large', {}, salon.el), course);
  new ResizeObserver(() => app.vue === 'course' && tracer()).observe(graph);

  /** Écart de chaque équipe à chaque relevé, avec la meilleure passée au même endroit (ou avec la mienne). */
  function ecarts() {
    const A = app.suivi, n = Math.max(...A.cars.map((c) => c.c.length)), ref = Array.from({ length: n }, (_, k) => (mode === 'moi' ? A.cars[app.meta.monId].c[k] : Math.min(...A.cars.map((c) => c.c[k] ?? Infinity))));
    return { n, pas: A.pas, L: A.cars.map((c) => ({ id: c.id, y: c.c.slice(0, n).map((t, k) => (ref[k] === undefined ? null : t - ref[k])).filter((t) => t !== null) })) };
  }
  function tracer() {
    const W = graph.clientWidth - 32, moi = app.meta.monId; if (W < 100 || app.vue !== 'course') return; if (moi === null) mode = 'tete';
    choix.replaceChildren(...(moi === null ? [] : [['tete', 'Avec la tête'], ['moi', 'Avec toi']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': k === mode, onclick: () => { mode = k; tracer(); } }, n))));
    if (!app.suivi || app.suivi.cars.every((c) => c.c.length < 2)) { graph.replaceChildren(h('p.muet', {}, 'Les courbes apparaissent dès que les voitures ont roulé quelques dizaines de kilomètres.')); return; }
    const E = ecarts(), etroit = W < 640, g = etroit ? 44 : 60, dr = etroit ? 8 : 150, H = etroit ? 290 : 380, haut = 22, bas = H - 26, km = app.route.total / 1000, dernier = (l) => l.y.at(-1) ?? 0;
    const portee = Math.max(...E.L.map((l) => l.y.length * E.pas)), xm = Math.min(km, Math.max(portee * 1.05, km / 6)), x = (k) => g + ((k * E.pas) / xm) * (W - g - dr);
    // Avec toi : l'échelle se cale sur les rivaux les plus proches, sinon une seule équipe en panne écrase tout
    const M = mode === 'moi' ? Math.max(300, ...E.L.filter((l) => l.id !== moi).map((l) => Math.abs(dernier(l))).sort((a, b) => a - b).slice(0, 4)) * 1.4 : Math.max(300, ...E.L.flatMap((l) => l.y)), y0 = mode === 'moi' ? -M : 0, y = (t) => haut + ((t - y0) / (M - y0)) * (bas - haut);
    const svg = s('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Écarts ${mode === 'moi' ? 'avec ton équipe' : 'avec la tête'} au fil des kilomètres. Les valeurs actuelles sont dans la liste des équipes.` }), cadre = s('clipPath', { id: 'cadre-ecarts' }, s('rect', { x: g, y: haut - 6, width: W - g, height: bas - haut + 12 })); svg.append(cadre);
    const P = [300, 600, 900, 1800, 3600, 7200, 14400, 28800].find((p) => (M - y0) / p <= 6) ?? 57600; for (let t = Math.ceil(y0 / P) * P; t <= M; t += P) svg.append(s('line', { x1: g, x2: W - dr, y1: y(t), y2: y(t), stroke: '#30434a', 'stroke-width': t === 0 ? 1.5 : 0.7 }), s('text', { x: g - 6, y: y(t) + 4, 'text-anchor': 'end' }, t === 0 ? (mode === 'moi' ? 'toi' : 'tête') : `${t < 0 ? '−' : '+'}${Math.abs(t) < 3600 ? `${Math.abs(t) / 60} min` : `${Math.floor(Math.abs(t) / 3600)} h${t % 3600 ? ' 30' : ''}`}`));
    for (const b of app.route.bivouacs) if (b.s / 1000 < xm) { const u = g + (b.s / 1000 / xm) * (W - g - dr); svg.append(s('line', { x1: u, x2: u, y1: haut - 6, y2: bas, stroke: '#a9b8b6', 'stroke-dasharray': '2 5', opacity: 0.6 })); if (!etroit) svg.append(s('text', { x: u, y: 11, 'text-anchor': 'middle' }, b.nom)); }
    svg.append(s('text', { x: g, y: H - 6 }, 'km 0'), s('text', { x: W - dr, y: H - 6, 'text-anchor': 'end' }, `km ${Math.round(xm)}`));
    const zone = s('g', { 'clip-path': 'url(#cadre-ecarts)' }), poids = (l) => (l.id === moi ? 2 : l.id === vise ? 1 : 0), coul = (l) => (l.id === moi ? MOI : l.id === vise ? VISE : '#7d9096'); svg.append(zone); const pris = [];
    for (const l of [...E.L].sort((a, b) => poids(a) - poids(b))) {
      if (l.y.length < 2) continue; const p = poids(l), fin = dernier(l), yf = y(fin); zone.append(s('path', { d: l.y.map((t, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)} ${y(t).toFixed(1)}`).join(''), fill: 'none', stroke: coul(l), 'stroke-width': p ? 2.6 : 1.3, opacity: p ? 1 : 0.65, 'stroke-linejoin': 'round' }));
      zone.append(s('circle', { cx: x(l.y.length - 1), cy: yf, r: p ? 4.5 : 2.5, fill: coul(l), stroke: 'var(--panneau)', 'stroke-width': 1.5 }));
    }
    // Noms à droite, du plus important au moins important, sans se chevaucher
    if (!etroit) for (const l of [...E.L].filter((q) => q.y.length > 1).sort((a, b) => poids(b) - poids(a) || dernier(a) - dernier(b))) { const yf = y(dernier(l)); if (yf < haut - 6 || yf > bas + 6 || pris.some((q) => Math.abs(q - yf) < 14)) continue; pris.push(yf); svg.append(s('text', { x: Math.min(W - dr, x(l.y.length - 1)) + 9, y: yf + 4, class: poids(l) ? 'fort' : '' }, v(l.id).nom.slice(0, 20))); }
    const trait = s('line', { y1: haut - 6, y2: bas, stroke: '#f3ecdc', opacity: 0 }); svg.append(trait);
    const lire = (e) => { const r = svg.getBoundingClientRect(), k = Math.max(0, Math.min(E.n - 1, Math.round(((e.clientX - r.left - g) / (W - g - dr)) * (xm / E.pas)))); trait.setAttribute('x1', x(k)); trait.setAttribute('x2', x(k)); trait.setAttribute('opacity', 0.8); montrerBulle([`Au km ${k * E.pas}`, ...E.L.filter((l) => l.y[k] !== undefined).sort((a, b) => a.y[k] - b.y[k]).map((l, n) => `${n + 1}. ${v(l.id).nom} ${mode === 'moi' ? (l.id === moi ? '' : `${duVoisin(l.y[k])} ${l.y[k] < 0 ? 'devant' : 'derrière'}`) : ecart(l.y[k])}`)].join('\n'), e.clientX, e.clientY); };
    svg.addEventListener('pointermove', lire); svg.addEventListener('pointerdown', lire); svg.addEventListener('pointerleave', () => { cacherBulle(); trait.setAttribute('opacity', 0); });
    graph.replaceChildren(svg, h('div.legende.petit', {}, moi !== null && h('span', {}, h('i', { style: `background:${MOI}` }), v(moi).nom), vise !== null && vise !== moi && h('span', {}, h('i', { style: `background:${VISE}` }), v(vise).nom), h('span.muet', {}, h('i', { style: 'background:#7d9096' }), 'Les autres équipes'), h('span.muet', {}, 'Une courbe qui descend perd du temps. Un arrêt fait une marche.')));
  }

  const situation = (r) => (r.fin ? 'Arrivé' : r.et === 0 ? 'Pas encore parti' : r.et === 2 ? `${INCIDENTS[r.op].nom}, encore ${minutes(r.reste)}` : `Roule, km ${Math.round(r.s / 1000)}`);
  function fiche(r) {
    const c = v(r.id), H = app.suivi?.cars.find((x) => x.id === r.id)?.h ?? [], abime = [FUMEE[r.fu], TOLE[r.to], r.cr && 'pneu crevé'].filter(Boolean);
    return h('div.fiche', {}, h('p', {}, `${c.joueur ? `Équipe de ${c.joueur}` : 'Équipe de l’ordinateur'}, ${c.modele} n° ${c.numero}, pneus ${PNEUS[r.pn].nom.toLowerCase()}.`), h('p', {}, h('b', {}, 'Vu de l’extérieur : '), abime.length ? `${abime.join(', ')}.` : 'rien d’anormal.'), h('p.muet.petit', {}, `${r.dbl} dépassement${r.dbl > 1 ? 's' : ''} en piste, ${duree(r.arr)} à l’arrêt en tout, pointe à ${r.vm} km/h.`),
      H.length ? h('div.journal', {}, [...H].reverse().map((a) => h('div', {}, h('span.muet', {}, `${heure(app.meta.heureDepart + a.t / 3600)} km ${a.km} `), `${INCIDENTS[a.g].nom}, ${minutes(Math.max(60, a.d))}${a.pn === null ? '' : `, repart en pneus ${PNEUS[a.pn].nom.toLowerCase()}`}`))) : h('p.muet.petit', {}, 'Aucun arrêt pour l’instant.'),
      h('p', {}, h('button.petit', { type: 'button', onclick: () => { app.suivreVoiture(r.id); } }, 'Voir à l’image')));
  }
  function remplir() {
    const L = app.live; if (!L || !app.meta.cars.length) { liste.replaceChildren(); lignes = []; return; }
    if (lignes.length !== L.cl.length) { lignes = L.cl.map(() => { const l = { rg: h('b.rg'), i: h('i'), nm: h('span.nm'), et: h('span.muet.petit'), ec: h('span.ec'), f: h('div') }; l.b = h('button', { type: 'button', onclick: () => { vise = vise === l.r.id ? null : l.r.id; cle = ''; remplir(); tracer(); } }, l.rg, l.i, h('span', {}, l.nm, l.et), l.ec); l.el = h('article.panneau', {}, l.b, l.f); return l; }); liste.replaceChildren(...lignes.map((l) => l.el)); cle = ''; }
    L.cl.forEach((r, k) => { const l = lignes[k], c = v(r.id); l.r = r; l.rg.textContent = k + 1; l.i.style.background = c.couleur; l.nm.replaceChildren(h('b', {}, c.nom), c.joueur && c.joueur !== c.nom ? ` ${c.joueur}` : ''); l.et.textContent = `${c.joueur ? '' : 'Ordinateur. '}${situation(r)}`; l.ec.textContent = r.fin ? duree(r.fin) : ecart(r.e); l.el.classList.toggle('moi', r.id === app.meta.monId); l.b.setAttribute('aria-expanded', r.id === vise); });
    const n = JSON.stringify([vise, L.cl.findIndex((r) => r.id === vise), app.suivi?.cars.find((c) => c.id === vise)?.h.length, L.cl.find((r) => r.id === vise)?.dbl, Math.floor(L.T / 60)]); if (n === cle) return; cle = n; for (const l of lignes) l.f.replaceChildren(...(l.r.id === vise ? [fiche(l.r)] : []));
  }
  function entete() { const L = app.live, moi = L?.cl.findIndex((r) => r.id === app.meta.monId) ?? -1; const fin = app.meta.phase === 'fin'; titre.replaceChildren(h('div', {}, h('h1', {}, fin ? 'Résultats' : 'La course'), h('p.muet', {}, fin ? `${app.route.depart} → ${app.route.arrivee}. Le prochain parcours s’ouvre ${COURSE.entracte} h après la dernière arrivée.` : moi < 0 ? 'Tu suis cette course en spectateur.' : L.cl[moi].e === null ? 'Ton équipe attend son départ.' : `Ton équipe est ${rang(moi)}${moi ? `, à ${duVoisin(L.cl[moi].e)} de la tête` : ''}.`))); }
  let vu = ''; function raconter() { const fin = app.meta.phase === 'fin' && app.live?.cl.every((r) => r.fin), c = `${app.meta.phase} ${fin} ${app.suivi?.faits.length} ${!!app.bilan}`; if (c === vu) return; vu = c; recit.replaceChildren(tempsForts(app)); final.replaceChildren(...(fin ? resultats(app).filter(Boolean) : [])); }
  function tout() { const avant = app.meta.phase === 'inscription'; salon.el.hidden = !avant; course.hidden = avant; if (avant) return salon.montrer(); vu = ''; entete(); remplir(); raconter(); tracer(); }
  app.on('nouvelle', () => { vise = null; mode = 'tete'; lignes = []; }); app.on('live', () => { if (app.vue === 'course') { entete(); remplir(); raconter(); } }); app.on('suivi', () => { if (app.vue === 'course') { cle = ''; remplir(); raconter(); tracer(); } }); app.on('course', () => app.vue === 'course' && tout());
  return { montrer: tout };
}
