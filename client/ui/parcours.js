// Parcours en détail : carte, étapes, profil et roadbook. Le plan se règle dans Préparer / Stratégie (preparer.js).
import { h, bulle, vers } from '/util.js';
import { STEP, notesRoadbook, SURFACES, SECTEURS_PAR_ETAPE } from '/shared/route.js';
import { profil, camembert } from './graphes.js';
import { phrase } from './meteo.js';
import { mot } from '/shared/echelles.js';
import { previsions, traits, difficulte, lieuEtape, tracerRoute, cadrer, icone, conseils } from './secteur.js';

export function vueParcours(el, app) {
  let sel = 0, niveau = 1, route, canvas, points = [];
  const reperes = h('div.legende.petit'), carte = h('div'), etapes = h('div'), detail = h('div');
  el.append(h('div.large.parcours', {}, carte, etapes, detail));

  const avant = () => app.meta.phase === 'inscription';

  function dessinerCarte() {
    if (!canvas?.clientWidth) return; const W = canvas.clientWidth, H = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = canvas.getContext('2d'); canvas.width = W * d; canvas.height = H * d; c.setTransform(d, 0, 0, d, 0, 0);
    const N = route.N, m = 26, { px, pz } = cadrer(route, m, m + 8, W - 2 * m, H - 2 * m - 20);
    c.clearRect(0, 0, W, H); tracerRoute(c, route, px, pz);
    const q = route.secteurs[sel]; c.strokeStyle = '#f3ecdc'; c.lineWidth = 1.5; c.setLineDash([3, 3]); for (const x of [q.s0, q.s1]) { const i = Math.min(N - 1, Math.round(x / STEP)); c.beginPath(); c.moveTo(px(i), 4); c.lineTo(px(i), H - 4); c.stroke(); } c.setLineDash([]);
    points = [];
    c.font = '12px system-ui'; c.textAlign = 'center'; const noms = [];
    const lieu = (sm, txt, bas) => { const i = Math.min(N - 1, Math.round(sm / STEP)), x = px(i), y = pz(i); c.fillStyle = '#f3ecdc'; c.beginPath(); c.moveTo(x - 6, y + 4); c.lineTo(x, y - 7); c.lineTo(x + 6, y + 4); c.fill(); if (W <= 700) { const n = noms.push(txt); c.strokeStyle = '#162226'; c.lineWidth = 5; c.strokeText(n, x, y - 11); c.fillText(n, x, y - 11); } else { const X = Math.max(40, Math.min(W - 40, x)), Y = bas ? y + 26 : y - 16; c.strokeStyle = '#162226'; c.lineWidth = 5; c.strokeText(txt, X, Y); c.fillText(txt, X, Y); } points.push({ x, y, txt: `${txt}\nkm ${Math.round(sm / 1000)}` }); };
    lieu(0, route.depart); route.bivouacs.forEach((b, i) => lieu(b.s, b.nom, i % 2)); lieu(route.total, route.arrivee); reperes.replaceChildren(...noms.map((n, k) => h('span', {}, h('b', {}, k + 1), ` ${n}`)));
    if (app.live) for (const r of [...app.live.cl].reverse()) { if (r.et === 0) continue; const v = app.meta.cars[r.id], i = Math.min(N - 1, Math.round(r.s / STEP)), x = px(i), y = pz(i), moi = r.id === app.meta.monId; c.fillStyle = v.couleur; c.strokeStyle = moi ? '#ffc531' : '#0e171a'; c.lineWidth = moi ? 3 : 2; c.beginPath(); c.arc(x, y, moi ? 8 : 6, 0, 7); c.fill(); c.stroke(); points.push({ x, y, txt: `${v.nom}\nkm ${Math.round(r.s / 1000)}` }); }
  }
  function rendre() {
    if (!app.route) return; route = app.route; const p = (r) => Math.round(r * 100);
    const bio = {}; for (const q of route.secteurs) for (const t of q.terrain) bio[t.nom] = (bio[t.nom] || 0) + t.p; const tot = Object.values(bio).reduce((a, b) => a + b, 0);
    canvas = h('canvas', { style: 'width:100%;height:230px', role: 'img', 'aria-label': 'Carte du parcours' });
    canvas.addEventListener('click', (e) => { const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left - 26) / (r.width - 52)) * route.X[route.N - 1]; let i = 0; while (i < route.N - 1 && route.X[i] < x) i += 50; choisir(Math.min(route.secteurs.length - 1, Math.floor((Math.min(i, route.N - 1) * STEP) / route.secteurs[0].s1))); });
    bulle(canvas, (e) => { if (!e) return 'Carte du parcours'; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, b = points.map((q) => [Math.hypot(q.x - x, q.y - y), q]).sort((a, b) => a[0] - b[0])[0]; return b && b[0] < 24 ? b[1].txt : 'Touche la carte pour ouvrir un secteur'; });
    const S = route.secteurs, moyenne = (l) => SURFACES.map((_, i) => l.reduce((t, q) => t + q.surf[i], 0) / l.length), deniv = S.reduce((t, q) => t + q.deniv, 0);
    const nb = (v) => Math.round(v).toLocaleString('fr-FR');
    carte.replaceChildren(h('header.hero', {},
      h('div', {}, h('p.muet', {}, avant() ? 'Le parcours de la prochaine course' : 'Le parcours de la course'), h('h1', {}, `${route.depart} → ${route.arrivee}`),
        h('p', {}, h('b', {}, `${route.caractere.nom}. `), route.caractere.dit), h('p', {}, `Une seule route, d’un bout à l’autre, à travers ${Object.keys(bio).length} types de paysage. On y rencontre surtout : ${Object.entries(bio).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k.toLowerCase()} (${p(v / tot)} %)`).join(', ')}.`),
        h('div.chiffres', {}, ...[[`${nb(route.total / 1000)} km`, 'de A à B'], [String(route.bivouacs.length + 1), 'étapes'], [`${nb(deniv)} m`, 'de montée'], [nb(S.reduce((t, q) => t + q.virages, 0)), 'virages serrés']].map(([a, b]) => h('div', {}, h('b', {}, a), h('span.muet', {}, b)))),
        avant() && h('p', {}, h('button.fort', { onclick: () => app.aller('preparer') }, 'Préparer ma course'))),
      h('div.panneau', {}, h('h3', {}, 'Types de sol'), camembert(moyenne(S), { taille: 116 }))),
      h('div.panneau.graph', {}, canvas, reperes, h('p.petit.muet', { style: 'margin:8px 0 0' }, 'Entre les pointillés : le secteur ouvert plus bas.')));
    const E = Array.from({ length: route.bivouacs.length + 1 }, (_, k) => S.slice(k * SECTEURS_PAR_ETAPE, (k + 1) * SECTEURS_PAR_ETAPE)), lieu = (k) => lieuEtape(route, k);
    etapes.replaceChildren(h('h2', {}, 'Les étapes'), h('div.etapes', {}, ...E.map((l, k) => {
      const ter = {}; for (const q of l) for (const t of q.terrain) ter[t.nom] = (ter[t.nom] || 0) + t.p; const diff = Math.round(l.reduce((t, q) => t + q.difficulte, 0) / l.length);
      return h('button.etape-carte', { onclick: () => { choisir(k * SECTEURS_PAR_ETAPE); detail.scrollIntoView({ behavior: 'smooth' }); } }, camembert(moyenne(l), { taille: 52, legende: false }),
        h('span', {}, h('b', {}, `${k + 1}. ${lieu(k - 1)} → ${lieu(k)}`), h('span.muet.petit', {}, Object.entries(ter).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n.toLowerCase()).join(', ')),
          h('span.petit', {}, difficulte(diff), ` ${nb((l.at(-1).s1 - l[0].s0) / 1000)} km, passage vers ${vers(app.passage(l[0].i))}`)));
    })));
    detailler(); dessinerCarte();
  }
  function choisir(i) { sel = i; detailler(); dessinerCarte(); }
  app.voirSecteur = (i) => { app.aller('parcours'); choisir(i); };
  function detailler() {
    const q = route.secteurs[sel], m = previsions(app, q), notes = notesRoadbook(route, q.s0, q.s1, niveau);
    detail.replaceChildren(h('h2', {}, 'Secteur par secteur'), h('div.sects', { role: 'group', 'aria-label': 'Choisir un secteur' }, ...route.secteurs.map((x) => h('button', { 'aria-pressed': x.i === sel, onclick: () => choisir(x.i), bulle: `${x.nom}\nDifficulté ${x.difficulte}/5` }, String(x.i + 1)))),
      h('div.duo', { style: 'margin-top:16px' },
        h('div', {}, h('h3', {}, `Secteur ${sel + 1} · ${q.nom}`), h('p', {}, difficulte(q.difficulte), ` ${q.terrain.map((t) => t.nom.toLowerCase()).join(', ')}`), camembert(q.surf),
          profil(route, q.s0, q.s1, { hauteur: 170, marqueurs: route.dangers.filter((d) => d.niveau === 3 && d.s >= q.s0 && d.s < q.s1).map((d) => ({ s: d.s, c: '#ff6257', w: 2 })) }), h('p.petit.muet', {}, 'Traits rouges : dangers majeurs.'),
          h('div.stats', { style: 'margin:14px 0' }, ...[[`${Math.round((q.s1 - q.s0) / 1000)} km`, 'distance'], [`${q.deniv} m`, 'de montée'], [`${q.dangers} dont ${q.dangers3} majeurs`, 'dangers'], [String(q.virages), 'virages serrés']].map(([a, b]) => h('div', {}, h('b', {}, a), h('span', {}, b)))),
          traits(route, q), h('h3', {}, `Météo vers ${vers(m.hp)}`), h('p', {}, `${phrase(m)}, ${mot('temperature', m.temp)} (${m.temp} °C), ${m.nuit ? 'de nuit' : 'de jour'}. Prévision ${mot('confiance', m.confiance)}.`),
          h('h3', {}, 'Les notes du copilote'), h('ul', { style: 'padding-left:20px;margin:8px 0' }, ...conseils(q, m, app.route).map((c) => h('li', {}, c))), h('button', { onclick: () => app.reglerSecteur(sel) }, avant() ? 'Régler ce secteur dans mon plan' : 'Voir ce secteur dans ma stratégie')),
        h('div', {}, h('div.rang', { style: 'margin-bottom:10px' }, h('h3', {}, 'Roadbook'), h('div.segment.pousse', {}, ...[[1, 'Essentiel'], [0, 'Complet'], [2, 'Dangers']].map(([n, t]) => h('button', { 'aria-pressed': niveau === n, onclick: () => { niveau = n; detailler(); } }, t)))),
          h('div.tablewrap', {}, h('ol.notes', {}, ...notes.slice(0, 400).map((n) => h(`li.n${n.niveau}`, {}, h('b', {}, `km ${(n.s / 1000).toFixed(1).replace('.', ',')}`), icone(n), h('span', {}, n.txt), h('span.muet.petit', {}, n.type === 'virage' ? ['', '', 'freiner', 'freiner fort'][n.niveau] : n.type === 'danger' ? ['', 'prudence', 'ralentir', 'très dangereux'][n.niveau] : '')))))))
    );
    const L = detail.querySelector('.sects'), b = L.children[sel]; L.scrollLeft = b.offsetLeft - L.offsetLeft - L.clientWidth / 2 + b.offsetWidth / 2;
  }
  app.on('nouvelle', () => { sel = 0; if (app.vue === 'parcours') rendre(); }); app.on('live', () => { if (app.vue === 'parcours') dessinerCarte(); }); addEventListener('resize', () => app.vue === 'parcours' && dessinerCarte());
  return { montrer: rendre };
}
