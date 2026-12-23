// GPS du direct : la route à venir vue de dessus, dans le sens de la marche. Suit la voiture à l'image.
import { h, COUL_SURF } from '/util.js';
import { STEP, notesRoadbook } from '/shared/route.js';
import { tracerRoute, cadrer, icone } from './secteur.js';

const ZOOMS = [[1200, '1 km'], [6000, '6 km'], [0, 'Parcours']]; // m visibles devant la voiture, 0 : tout le parcours

export function creerGps(el, app) {
  let zoom = 0, avant = 0, cap = null, note = 0, fond = null;
  const canvas = h('canvas', { 'aria-label': 'Itinéraire à venir', role: 'img' }), nom = h('span'), suite = h('div.suite'), bivouac = h('div.petit.muet');
  const bouton = h('button', { type: 'button', bulle: 'Changer l’échelle du GPS', onclick: () => { zoom = (zoom + 1) % ZOOMS.length; avant = 0; nommer(); } }, nom), boite = h('div.hud.gps', { hidden: true }, canvas, bouton, h('div.infos', {}, suite, bivouac)); el.append(boite);
  const nommer = () => { nom.textContent = ZOOMS[zoom][1]; bouton.setAttribute('aria-label', `Échelle du GPS : ${ZOOMS[zoom][1]}. Changer`); }; nommer();
  const pastille = (c, x, y, coul, r, bord) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = coul; c.fill(); c.strokeStyle = bord; c.lineWidth = 2; c.stroke(); };

  function dessiner(p, id) {
    const now = performance.now(); if (now - avant < 60) return; const dt = Math.min(1, (now - avant) / 1000); avant = now; boite.hidden = false;
    const W = canvas.clientWidth, H = canvas.clientHeight, d = Math.min(2, devicePixelRatio || 1); if (!W) return; if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); }
    const c = canvas.getContext('2d'), R = app.route, m = ZOOMS[zoom][0], cars = app.tele?.snaps.at(-1)?.c, moi = app.meta.monId; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H); c.lineCap = 'round'; c.lineJoin = 'round';
    if (!m) entier(c, W, H, d, id); else {
      // Direction : la route sur le premier tiers visible, lissée pour que la carte tourne sans à-coups
      const i0 = Math.max(0, p.i - Math.round(m * 0.12 / STEP)), i1 = Math.min(R.N - 1, p.i + Math.round(m / STEP)), v = Math.min(R.N - 1, p.i + Math.round(m * 0.3 / STEP)), but = v > p.i ? Math.atan2(R.Z[v] - p.z, R.X[v] - p.x) : R.TH[p.i];
      if (cap === null || dt > 0.5) cap = but; else { let e = but - cap; e -= Math.round(e / (2 * Math.PI)) * 2 * Math.PI; cap += e * Math.min(1, dt * 3); }
      const k = (H * 0.8) / m, C = Math.cos(cap), S = Math.sin(cap), ecran = (x, z) => { const X = x - p.x, Z = z - p.z; return [W / 2 + (Z * C - X * S) * k, H * 0.86 - (X * C + Z * S) * k]; }, pas = Math.max(1, Math.round(1.5 / (k * STEP)));
      const chemin = (a, b) => { c.beginPath(); for (let i = a; i <= b; i += pas) c.lineTo(...ecran(R.X[i], R.Z[i])); c.lineTo(...ecran(R.X[b], R.Z[b])); c.stroke(); };
      c.strokeStyle = '#000a'; c.lineWidth = 10; chemin(i0, i1); c.lineWidth = 5;
      for (let i = i0; i < i1;) { let j = i; while (j < i1 && R.SF[j] === R.SF[i]) j++; c.strokeStyle = COUL_SURF[R.SF[i]]; chemin(i, j); i = j; }
      const devant = p.s, loin = p.s + m;
      for (const g of R.dangers) if (g.niveau > 1 && g.s > devant && g.s < loin) { const [x, y] = ecran(R.X[Math.round(g.s / STEP)], R.Z[Math.round(g.s / STEP)]), r = g.niveau === 3 ? 6 : 4.5; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.8); c.lineTo(x - r, y + r * 0.8); c.closePath(); c.fillStyle = g.niveau === 3 ? '#ff6257' : '#ffb02e'; c.fill(); c.strokeStyle = '#0e171a'; c.lineWidth = 1.5; c.stroke(); }
      for (const b of R.bivouacs) if (b.s > i0 * STEP && b.s < loin) { const [x, y] = ecran(R.X[Math.round(b.s / STEP)], R.Z[Math.round(b.s / STEP)]); c.fillStyle = '#f3ecdc'; c.strokeStyle = '#0e171a'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 8, y + 6); c.lineTo(x, y - 8); c.lineTo(x + 8, y + 6); c.closePath(); c.stroke(); c.fill(); }
      if (cars) for (const [n, q] of cars) if (n !== id && Math.abs(q.s - p.s) < m) pastille(c, ...ecran(q.x, q.z), app.meta.cars[n].couleur, 5, n === moi ? '#ffc531' : '#0e171a');
      const [x, y] = ecran(p.x, p.z); c.save(); c.translate(x, y); c.rotate((p.cap ?? p.th) - cap); c.beginPath(); c.moveTo(0, -11); c.lineTo(8, 8); c.lineTo(0, 4); c.lineTo(-8, 8); c.closePath(); c.fillStyle = app.meta.cars[id].couleur; c.fill(); c.strokeStyle = '#f3ecdc'; c.lineWidth = 2; c.stroke(); c.restore();
    }
    if (now - note > 400) { note = now; annoncer(p); }
  }
  /** Tout le parcours : le tracé est dessiné une fois, seules les voitures bougent. */
  function entier(c, W, H, d, id) {
    const R = app.route, { px, pz, indice } = cadrer(R, 14, 34, W - 28, H - 50);
    if (fond?.R !== R || fond.w !== W || fond.h !== H) { const t = document.createElement('canvas'); t.width = W * d; t.height = H * d; const f = t.getContext('2d'); f.scale(d, d); tracerRoute(f, R, px, pz, 3); f.fillStyle = '#f3ecdc'; for (const b of R.bivouacs) { const i = indice(b.s), x = px(i), y = pz(i); f.beginPath(); f.moveTo(x - 4, y + 3); f.lineTo(x, y - 5); f.lineTo(x + 4, y + 3); f.fill(); } fond = { R, w: W, h: H, t }; }
    c.drawImage(fond.t, 0, 0, W, H); const L = [...(app.live?.cl ?? [])].filter((r) => r.et !== 0).sort((a, b) => (a.id === id) - (b.id === id));
    for (const r of L) { const i = indice(r.s); pastille(c, px(i), pz(i), app.meta.cars[r.id].couleur, r.id === id ? 6 : 4, r.id === id ? '#f3ecdc' : r.id === app.meta.monId ? '#ffc531' : '#0e171a'); }
  }
  /** Prochaine difficulté et prochain bivouac. */
  function annoncer(p) {
    const R = app.route, n = notesRoadbook(R, p.s + 5, p.s + 4000, 1).find((x) => x.type !== 'terrain'), b = R.bivouacs.find((x) => x.s > p.s), d = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10e3 ? 1 : 0).replace('.', ',')} km`);
    const cle = n ? `${n.s}|${d(n.s - p.s)}` : ''; if (suite.dataset.cle !== cle) { suite.dataset.cle = cle; suite.replaceChildren(...(n ? [icone(n), h('span', {}, h('b', {}, d(n.s - p.s)), ` ${n.txt}`)] : [h('span', {}, 'Rien à signaler')])); }
    bivouac.textContent = b ? `Bivouac ${b.nom} dans ${d(b.s - p.s)}` : `Arrivée dans ${d(R.total - p.s)}`;
  }
  return { dessiner, cacher() { boite.hidden = true; cap = null; } };
}
