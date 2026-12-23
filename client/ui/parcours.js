// Carte, profil et roadbook.
import { h, s, bulle, heure } from '/util.js';
import { STEP, notesRoadbook, SURFACES, SECTEURS_PAR_ETAPE } from '/shared/route.js';
import { prevision } from '/shared/weather.js';
import { profil, camembert } from './graphes.js';
import { COUL_SURF } from '/util.js';

const icone = (n) => {
  const g = s('svg', { viewBox: '0 0 40 36', width: 40, height: 36, 'aria-hidden': 'true' }), t = { fill: 'none', stroke: '#f3ecdc', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  if (n.type === 'virage') { const a = Math.min(n.ang, 2.7) * n.dir, r = 13, ex = 20 + Math.sin(a) * r, ey = 18 - Math.cos(a) * r; g.append(s('path', { ...t, d: `M20 34 L20 22 Q20 18 ${ex} ${ey}` }), s('circle', { cx: 20, cy: 33, r: 2.6, fill: '#ffc531' })); const b = 0.5; g.append(s('path', { ...t, 'stroke-width': 2.4, d: `M${ex - Math.sin(a - b) * 7} ${ey + Math.cos(a - b) * 7} L${ex} ${ey} L${ex - Math.sin(a + b) * 7} ${ey + Math.cos(a + b) * 7}` })); }
  else if (n.type === 'danger') g.append(...Array.from({ length: n.niveau }, (_, i) => s('text', { x: 20 + (i - (n.niveau - 1) / 2) * 10, y: 26, 'text-anchor': 'middle', style: 'font:800 24px system-ui;fill:#ffb02e' }, '!')));
  else if (n.type === 'nav') g.append(s('path', { ...t, d: 'M20 34V20L10 6M20 20L31 6' }), s('circle', { cx: 20, cy: 20, r: 3, fill: '#ffc531' }));
  else if (n.type === 'bivouac') g.append(s('path', { ...t, d: 'M6 30L20 8L34 30Z' }));
  else g.append(s('path', { ...t, 'stroke-width': 2, d: 'M4 26q8-14 16 0t16 0' }));
  return g;
};

export function vueParcours(el, app) {
  let sel = 0, niveau = 1, route, canvas, points = [];
  const carte = h('div'), etapes = h('div'), detail = h('div');
  el.append(h('div.large.parcours', {}, carte, etapes, detail));

  function dessinerCarte() {
    if (!canvas?.clientWidth) return; const W = canvas.clientWidth, H = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1), c = canvas.getContext('2d'); canvas.width = W * d; canvas.height = H * d; c.setTransform(d, 0, 0, d, 0, 0);
    const N = route.N, m = 26; let z0 = 1e12, z1 = -1e12; for (let i = 0; i < N; i += 200) { z0 = Math.min(z0, route.Z[i]); z1 = Math.max(z1, route.Z[i]); }
    const px = (i) => m + (route.X[i] / route.X[N - 1]) * (W - 2 * m), pz = (i) => m + 8 + ((route.Z[i] - z0) / (z1 - z0)) * (H - 2 * m - 20);
    c.clearRect(0, 0, W, H); c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = '#0008'; c.lineWidth = 9; c.beginPath(); for (let i = 0; i < N; i += 100) c.lineTo(px(i), pz(i)); c.stroke();
    // Couleur : surface dominante par tranche de 2 km
    c.lineWidth = 4.5; for (let i = 0; i + 400 < N; i += 400) { const n = SURFACES.map(() => 0); for (let k = i; k < i + 400; k += 20) n[route.SF[k]]++; c.strokeStyle = COUL_SURF[n.indexOf(Math.max(...n))]; c.beginPath(); for (let k = i; k <= i + 400; k += 100) c.lineTo(px(k), pz(k)); c.stroke(); }
    const q = route.secteurs[sel]; c.strokeStyle = '#f3ecdc'; c.lineWidth = 1.5; c.setLineDash([3, 3]); for (const x of [q.s0, q.s1]) { const i = Math.min(N - 1, Math.round(x / STEP)); c.beginPath(); c.moveTo(px(i), 4); c.lineTo(px(i), H - 4); c.stroke(); } c.setLineDash([]);
    points = [];
    c.font = '12px system-ui'; c.textAlign = 'center';
    const lieu = (sm, txt, bas) => { const i = Math.min(N - 1, Math.round(sm / STEP)), x = px(i), y = pz(i); c.fillStyle = '#f3ecdc'; c.beginPath(); c.moveTo(x - 6, y + 4); c.lineTo(x, y - 7); c.lineTo(x + 6, y + 4); c.fill(); if (W > 700) { const X = Math.max(40, Math.min(W - 40, x)), Y = bas ? y + 26 : y - 16; c.strokeStyle = '#162226'; c.lineWidth = 5; c.strokeText(txt, X, Y); c.fillText(txt, X, Y); } points.push({ x, y, txt: `${txt}\nkm ${Math.round(sm / 1000)}` }); };
    lieu(0, route.depart); route.bivouacs.forEach((b, i) => lieu(b.s, b.nom, i % 2)); lieu(route.total, route.arrivee);
    if (app.live) for (const r of [...app.live.cl].reverse()) { if (r.et === 0) continue; const v = app.meta.cars[r.id], i = Math.min(N - 1, Math.round(r.s / STEP)), x = px(i), y = pz(i), moi = r.id === app.meta.monId; c.fillStyle = v.couleur; c.strokeStyle = moi ? '#ffc531' : '#0e171a'; c.lineWidth = moi ? 3 : 2; c.beginPath(); c.arc(x, y, moi ? 8 : 6, 0, 7); c.fill(); c.stroke(); points.push({ x, y, txt: `${v.nom}\nkm ${Math.round(r.s / 1000)}` }); }
  }
  function rendre() {
    if (!app.route) return; route = app.route; const p = (r) => Math.round(r * 100);
    const bio = {}; for (const q of route.secteurs) for (const t of q.terrain) bio[t.nom] = (bio[t.nom] || 0) + t.p; const tot = Object.values(bio).reduce((a, b) => a + b, 0);
    canvas = h('canvas', { style: 'width:100%;height:230px', role: 'img', 'aria-label': 'Carte du parcours' });
    canvas.addEventListener('click', (e) => { const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left - 26) / (r.width - 52)) * route.X[route.N - 1]; let i = 0; while (i < route.N - 1 && route.X[i] < x) i += 50; choisir(Math.min(23, Math.floor((Math.min(i, route.N - 1) * STEP) / route.secteurs[0].s1))); });
    bulle(canvas, (e) => { if (!e) return 'Carte du parcours'; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, b = points.map((q) => [Math.hypot(q.x - x, q.y - y), q]).sort((a, b) => a[0] - b[0])[0]; return b && b[0] < 24 ? b[1].txt : 'Touche la carte pour ouvrir un secteur'; });
    const S = route.secteurs, moyenne = (l) => SURFACES.map((_, i) => l.reduce((t, q) => t + q.surf[i], 0) / l.length), avant = app.meta.phase === 'inscription', deniv = S.reduce((t, q) => t + q.deniv, 0);
    const nb = (v) => Math.round(v).toLocaleString('fr-FR');
    carte.replaceChildren(h('header.hero', {},
      h('div', {}, h('p.muet', {}, avant ? 'Le parcours de la prochaine course' : 'Le parcours de la course'), h('h1', {}, `${route.depart} → ${route.arrivee}`),
        h('p', {}, `Une seule route, d’un bout à l’autre, à travers ${Object.keys(bio).length} types de paysage. On y rencontre surtout : ${Object.entries(bio).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k.toLowerCase()} (${p(v / tot)} %)`).join(', ')}.`),
        h('div.chiffres', {}, ...[[`${nb(route.total / 1000)} km`, 'de A à B'], [String(route.bivouacs.length + 1), 'étapes'], [`${nb(deniv)} m`, 'de montée'], [nb(S.reduce((t, q) => t + q.virages, 0)), 'virages serrés']].map(([a, b]) => h('div', {}, h('b', {}, a), h('span.muet', {}, b)))),
        avant && h('p', {}, h('button.fort', { onclick: () => app.aller('preparer') }, 'Préparer ma voiture'))),
      h('div.panneau', {}, h('h3', {}, 'Types de sol'), camembert(moyenne(S), { taille: 116 }))),
      h('div.panneau.graph', {}, canvas));
    const E = Array.from({ length: route.bivouacs.length + 1 }, (_, k) => S.slice(k * SECTEURS_PAR_ETAPE, (k + 1) * SECTEURS_PAR_ETAPE)), lieu = (k) => (k < 0 ? route.depart : k >= route.bivouacs.length ? route.arrivee : route.bivouacs[k].nom);
    etapes.replaceChildren(h('h2', {}, 'Les étapes'), h('div.etapes', {}, ...E.map((l, k) => {
      const ter = {}; for (const q of l) for (const t of q.terrain) ter[t.nom] = (ter[t.nom] || 0) + t.p; const diff = Math.round(l.reduce((t, q) => t + q.difficulte, 0) / l.length);
      return h('button.etape-carte', { onclick: () => { choisir(k * SECTEURS_PAR_ETAPE); detail.scrollIntoView({ behavior: 'smooth' }); } }, camembert(moyenne(l), { taille: 52, legende: false }),
        h('span', {}, h('b', {}, `${k + 1}. ${lieu(k - 1)} → ${lieu(k)}`), h('span.muet.petit', {}, Object.entries(ter).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n.toLowerCase()).join(', ')),
          h('span.petit', {}, h('span.diff', { 'aria-label': `Difficulté ${diff} sur 5` }, '●'.repeat(diff) + '○'.repeat(5 - diff)), ` ${nb((l.at(-1).s1 - l[0].s0) / 1000)} km, passage vers ${heure(app.heureDepart() + l[0].s0 / 1000 / 68)}`)));
    })));
    detailler(); dessinerCarte();
  }
  function choisir(i) { sel = i; detailler(); dessinerCarte(); }
  app.voirSecteur = (i) => { app.aller('parcours'); choisir(i); };
  function detailler() {
    const q = route.secteurs[sel], hp = app.heureDepart() + q.s0 / 1000 / 68, m = prevision(route.seed, (q.s0 + q.s1) / 2, hp, app.meta.phase === 'inscription' ? app.heureDepart() : app.heureCourse()), notes = notesRoadbook(route, q.s0, q.s1, niveau);
    const conseils = []; if (q.surf[0] > 0.35) conseils.push('Sable : pression basse et pneus Sable aident nettement.'); if (q.surf[2] > 0.3) conseils.push('Roche : pneus Renforcés ou pression haute pour limiter les crevaisons.'); if (q.surf[5] > 0.45) conseils.push('Goudron : bon endroit pour attaquer, le revêtement ménage la suspension.'); if (q.rough > 0.45) conseils.push('Chemin cassant : l’allure 2 ou 3 évite d’abîmer la suspension.'); if (m.risque > 0.45 && q.surf[3] > 0.2) conseils.push('Pluie possible sur de la terre : attention à la boue.'); if (m.nuit > 0.5) conseils.push('Probablement parcouru de nuit : l’éclairage compte.'); if (!conseils.length) conseils.push('Secteur sans piège particulier.');
    detail.replaceChildren(h('h2', {}, 'Secteur par secteur'), h('div.sects', { role: 'group', 'aria-label': 'Choisir un secteur' }, ...route.secteurs.map((x) => h('button', { 'aria-pressed': x.i === sel, onclick: () => choisir(x.i), bulle: `${x.nom}\nDifficulté ${x.difficulte}/5` }, String(x.i + 1)))),
      h('div.duo', { style: 'margin-top:16px' },
        h('div', {}, h('h3', {}, `Secteur ${sel + 1} · ${q.nom}`), h('p', {}, h('span.diff', { 'aria-label': `Difficulté ${q.difficulte} sur 5` }, '●'.repeat(q.difficulte) + '○'.repeat(5 - q.difficulte)), ` ${q.terrain.map((t) => t.nom.toLowerCase()).join(', ')}`), camembert(q.surf),
          profil(route, q.s0, q.s1, { hauteur: 170, marqueurs: route.dangers.filter((d) => d.niveau === 3 && d.s >= q.s0 && d.s < q.s1).map((d) => ({ s: d.s, c: '#ff6257', w: 2 })) }), h('p.petit.muet', {}, 'Traits rouges : dangers majeurs.'),
          h('div.stats', { style: 'margin:14px 0' }, ...[[`${Math.round((q.s1 - q.s0) / 1000)} km`, 'distance'], [`${q.deniv} m`, 'dénivelé positif'], [String(q.virages), 'virages serrés'], [`${q.dangers} dont ${q.dangers3} majeurs`, 'dangers'], [`${Math.round(m.risque * 100)} %`, `risque de pluie vers ${heure(hp)}`], [`${Math.round(m.temp)} °C`, m.nuit > 0.5 ? 'de nuit' : 'de jour']].map(([a, b]) => h('div', {}, h('b', {}, a), h('span', {}, b)))),
          h('h3', {}, 'L’avis du copilote'), h('ul', { style: 'padding-left:20px;margin:8px 0' }, ...conseils.map((c) => h('li', {}, c)))),
        h('div', {}, h('div.rang', { style: 'margin-bottom:10px' }, h('h3', {}, 'Roadbook'), h('div.segment.pousse', {}, ...[[1, 'Essentiel'], [0, 'Complet'], [2, 'Dangers']].map(([n, t]) => h('button', { 'aria-pressed': niveau === n, onclick: () => { niveau = n; detailler(); } }, t)))),
          h('div.tablewrap', {}, h('ol.notes', {}, ...notes.slice(0, 400).map((n) => h(`li.n${n.niveau}`, {}, h('b', {}, `km ${(n.s / 1000).toFixed(1).replace('.', ',')}`), icone(n), h('span', {}, n.txt), h('span.muet.petit', {}, n.type === 'virage' ? `rayon ${Math.round(n.r)} m` : n.type === 'danger' ? ['', 'prudence', 'ralentir', 'très dangereux'][n.niveau] : '')))))))
    );
    const L = detail.querySelector('.sects'), b = L.children[sel]; L.scrollLeft = b.offsetLeft - L.offsetLeft - L.clientWidth / 2 + b.offsetWidth / 2;
  }
  app.on('nouvelle', () => { sel = 0; if (app.vue === 'parcours') rendre(); }); app.on('live', () => { if (app.vue === 'parcours') dessinerCarte(); }); addEventListener('resize', () => app.vue === 'parcours' && dessinerCarte());
  return { montrer: rendre };
}
