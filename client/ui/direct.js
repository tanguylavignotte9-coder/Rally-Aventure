// Vue en direct : habillage télévisé, classement, stand de l'équipe.
import { h, ecart, duree, minutes, heure, vers } from '/util.js';
import { SURFACES, dangerEn } from '/shared/route.js';
import { PNEUS, VEHICULES, fiche } from '/shared/catalog.js';
import { nomRapport } from '/shared/boite.js';
import * as M from '/shared/model.js';
import { INCIDENTS, CAUSES, RISQUES } from '/shared/regles.js';
import { meteo, temps, bulletin } from '/shared/weather.js';
import { mot } from '/shared/echelles.js';
import { echelle } from './jauges.js';
import { iconeMeteo, nomTemps, bandeMeteo, phrase } from './meteo.js';
import { previsions, ventRoute, HAUT } from './secteur.js';
import { boutonsAllure } from './graphes.js';
import { creerGps } from './gps.js';
import { creerFil, phraseFil } from './fil.js';
import { cartesDilemmes, cleDilemmes, enAttente } from './dilemmes.js';

const OPS = Object.fromEntries(Object.entries(INCIDENTS).map(([k, x]) => [k, x.nom]));
const CAMS = [['auto', 'Réalisation TV'], ['heli', 'Hélico'], ['suivi', 'Poursuite'], ['bord', 'Bord de piste'], ['capot', 'Embarquée'], ['libre', 'Libre']];

export function vueDirect(el, app) {
  let tele = null, chargement = null, cible = null, manuel = false, duree_ = 'secteur';
  const canvas = h('canvas.scene', { 'aria-label': 'Retransmission 3D de la course' }), tour = h('div.hud.tour'), synthe = h('div.hud.synthe'), duel = h('div.hud.duel', { hidden: true }), cams = h('div.hud.cams'), fil = h('div.hud.fil', { 'aria-live': 'polite' }), stand = h('div.hud.stand'), apercu = h('div.hud.apercu'), volets = h('div.hud.volets', { role: 'group', 'aria-label': 'Panneaux' }), histoire = creerFil(app), histo = h('div.hud.histo', {}, h('div.rang', {}, h('h3', {}, 'Fil et messages'), h('button.discret.petit.pousse', { type: 'button', onclick: () => { ouvrir('fil'); dessinerCams(); } }, 'Fermer')), histoire.el);
  el.append(canvas, tour, synthe, duel, cams, fil, stand, histo, apercu, volets);
  const gps = creerGps(el, app), v = (id) => app.meta.cars[id];

  /** Sur petit écran, un seul panneau à la fois : le toucher encore le ferme et rend toute l'image. Sur grand écran, seul le fil s'ouvre et se ferme. */
  function ouvrir(k) { const v = el.dataset.volet === k ? '' : k; el.dataset.volet = v; if (v === 'fil') histoire.rendre(); dessinerVolets(); }
  function dessinerVolets() {
    const L = app.live, id = app.meta.monId, rg = L?.cl.findIndex((r) => r.id === id) ?? -1, B = [L && ['tour', rg >= 0 ? `Classement : ${rg ? `${rg + 1}e` : '1er'}` : 'Classement'], id !== null && app.moi && ['stand', 'Mon équipe'], ['fil', app.nonLus ? `Fil (${app.nonLus})` : 'Fil']].filter(Boolean), c = JSON.stringify([B, el.dataset.volet, enAttente(app)]); if (volets.dataset.c === c) return; volets.dataset.c = c;
    volets.replaceChildren(...B.map(([k, n]) => h('button', { type: 'button', 'aria-pressed': el.dataset.volet === k, onclick: () => ouvrir(k) }, n, k === 'stand' && enAttente(app) && h('i.pastille', { role: 'img', 'aria-label': 'décision à prendre' }))));
  }
  function dessinerCams() {
    cams.replaceChildren(...[h('select', { 'aria-label': 'Caméra', onchange: (e) => { if (tele) tele.mode = e.target.value; } }, CAMS.map(([k, n]) => h('option', { value: k, selected: (tele?.mode ?? 'auto') === k }, n))), ...CAMS.map(([k, n]) => h('button.cam', { 'aria-pressed': (tele?.mode ?? 'auto') === k, onclick: () => { if (tele) tele.mode = k; dessinerCams(); } }, n)), app.meta.monId !== null && h('button', { 'aria-pressed': cible === app.meta.monId && manuel, onclick: () => suivre(app.meta.monId) }, 'Ma voiture'), h('button', { 'aria-pressed': app.reglagesSon.actif, onclick: () => app.reglerSon({ actif: !app.reglagesSon.actif }) }, app.reglagesSon.actif ? 'Son actif' : 'Son coupé'), h('button.large-seul', { onclick: app.dialogueSon }, 'Réglages du son'), h('button.large-seul', { onclick: app.dialogueImage }, 'Image'), h('button.large-seul', { 'aria-pressed': el.dataset.volet === 'fil', onclick: () => { ouvrir('fil'); dessinerCams(); } }, 'Fil et messages')].filter(Boolean));
  }
  function suivre(id) { if (manuel && cible === id) { manuel = false; } else { manuel = true; cible = id; } if (tele) tele.cible = manuel ? cible : null; dessinerTour(); dessinerCams(); }
  app.suivreVoiture = (id) => { cible = id; manuel = true; if (tele) tele.cible = id; app.aller('direct'); };
  // Deux lectures du classement : au temps de course (départs décalés compensés) ou écart réel avec la voiture de devant
  let lignes = [], mode = localStorage.getItem('classement') === 'piste' ? 'piste' : 'chrono'; const titre = h('span');
  const modes = [['chrono', 'Au chrono', 'Écart avec le premier, départs décalés compensés'], ['piste', 'En piste', 'Ordre sur la route, et écart réel avec la voiture de devant']].map(([k, n, aide]) => h('button', { type: 'button', 'data-k': k, bulle: aide, onclick: () => { mode = k; localStorage.setItem('classement', k); dessinerTour(); } }, n));
  const delta = (r) => (r.pr === 0 ? 'En tête' : r.pd === null ? 'à venir' : r.pd < 0.05 ? '+0.0' : ecart(r.pd));
  function dessinerTour() {
    const L = app.live; if (!L) { tour.hidden = true; return; } tour.hidden = false; const suivi = tele?.sujet ?? cible;
    if (lignes.length !== L.cl.length) {
      lignes = L.cl.map(() => { const l = { rg: h('span.rg'), i: h('i'), nm: h('span.nm'), ec: h('span.ec') }; l.b = h('button', { onclick: () => suivre(l.r.id), bulle: () => `${v(l.r.id).nom}\nkm ${Math.round(l.r.s / 1000)} · ${l.r.dbl} dépassement${l.r.dbl > 1 ? 's' : ''}\n${duree(l.r.arr)} à l’arrêt · pointe ${l.r.vm} km/h` }, l.rg, l.i, l.nm, l.ec); return l; });
      tour.replaceChildren(h('div.tete', {}, h('span', {}, 'Classement'), titre), h('div.segment', { role: 'group', 'aria-label': 'Type de classement' }, modes), ...lignes.map((l) => l.b));
    }
    titre.textContent = app.meta.phase === 'fin' ? 'FINAL' : 'DIRECT';
    for (const b of modes) b.setAttribute('aria-pressed', b.dataset.k === mode);
    (mode === 'piste' ? [...L.cl].sort((a, b) => a.pr - b.pr) : L.cl).forEach((r, k) => { const l = lignes[k], c = v(r.id); l.r = r; l.b.className = r.id === app.meta.monId ? 'moi' : ''; l.b.setAttribute('aria-pressed', suivi === r.id); l.rg.textContent = k + 1; l.i.style.background = c.couleur; l.nm.textContent = c.nom; l.ec.textContent = mode === 'piste' ? (r.et === 2 ? OPS[r.op] : delta(r)) : r.fin ? duree(r.fin) : r.et === 2 ? OPS[r.op] : ecart(r.e); });
  }
  let ped = null, vit = null, rap = null, tours = null, boite = null, ciel = null, vuCiel = '', pq = null, tPq = 0, info = null, dernier = null;
  function dessinerSynthe() {
    const id = tele?.sujet, L = app.live; if (id === null || id === undefined || !L) { synthe.hidden = true; gps.cacher(); el.classList.add('sans-synthe'); return; } el.classList.remove('sans-synthe'); synthe.hidden = false;
    const c = v(id), rg = L.cl.findIndex((r) => r.id === id), r = L.cl[rg], q = app.route.secteurs[Math.min(app.route.secteurs.length - 1, Math.floor(r.s / app.route.secteurs[0].s1))];
    if (dernier !== id) { dernier = id; vit = h('b', {}, '0'); rap = h('b', {}, 'N'); tours = h('i.tours', { 'aria-hidden': 'true' }); boite = VEHICULES.find((x) => x.id === c.type).boite; ped = [h('i', { style: '--c:#4fc38a' }), h('i', { style: '--c:#ff6257' })]; info = h('span'); ciel = h('span.ciel'); vuCiel = ''; pq = h('div.pourquoi', { 'aria-live': 'off' }); tPq = 0; synthe.replaceChildren(h('div.num', { style: `--c:${c.couleur}` }, String(c.numero)), h('div.id', {}, h('b', {}, c.nom), ciel, h('br'), info, pq), h('div.kmh', {}, vit, h('span', {}, 'km/h')), h('div.rap', { title: 'Rapport engagé et régime du moteur' }, rap, tours), h('div.ped', { 'aria-hidden': 'true' }, ped)); }
    const T = temps(meteo(app.route, r.s, app.meta.heureDepart + L.T / 3600, mT)), nuit = mT.nuit > 0.5, cle = `${T.id}${nuit}`; if (cle !== vuCiel) { vuCiel = cle; ciel.replaceChildren(iconeMeteo(T, nuit, 17), ` ${nomTemps(T, nuit)} · ${c.modele}`); }
    info.textContent = `P${rg + 1} · km ${Math.round(r.s / 1000)} · ${r.et === 2 ? `${OPS[r.op]}, encore ${minutes(r.reste)}` : r.et === 3 ? 'Arrivé' : r.et === 0 ? `Départ dans ${minutes(c.tDepart - L.T)}` : `${SURFACES[app.route.SF[Math.min(app.route.N - 1, Math.round(r.s / 5))]].nom} · secteur ${q.i + 1}`}${r.cr ? ' · CREVAISON' : ''}`;
    const autre = L.cl.map((o) => ({ o, d: Math.abs(o.s - r.s) })).filter((o) => o.o.id !== id && o.o.et === 1 && r.et === 1 && o.d < 120).sort((a, b) => a.d - b.d)[0];
    duel.hidden = !autre; if (autre) { const [a, b] = autre.o.s > r.s ? [autre.o, r] : [r, autre.o]; duel.replaceChildren(`Duel : ${v(a.id).nom} – ${v(b.id).nom} · `, h('b', {}, `${Math.round(autre.d)} m`)); }
  }
  /** Une phrase qui explique la conduite : ce qui fait lever le pied, ou le danger qui arrive. */
  function pourquoi(p) {
    if (p.etat !== 1) return ''; const R = app.route; let g = null; for (let i = p.i, z = Math.min(R.N - 1, p.i + 64); i < z && !g; i++) g = dangerEn(R, i);
    const m = g ? Math.max(0, Math.round((g.s - p.s) / 10) * 10) : 0, nom = g && `${g.type.toLowerCase()}${g.c ? (g.c > 0 ? ' à droite' : ' à gauche') : ''}${m ? `, ${m} m` : ''}`;
    const lent = p.frein > 0.08 ? 'Freine' : p.gaz < 0.25 && p.v > 4 ? 'Lève le pied' : '';
    if (lent && p.cause) return `${lent} : ${(CAUSES[p.cause] === 'danger' && nom) || CAUSES[p.cause]}`;
    return nom ? (g.libre && g.c ? `Contourne : ${nom}` : `Danger : ${nom}`) : '';
  }
  function surImage(p) { if (!vit || !p) return; gps.dessiner(p, tele.sujet); const now = performance.now(); if (now - tPq > 350) { const t = pourquoi(p); if (t !== pq.textContent) { pq.textContent = t; pq.classList.toggle('frein', /^(Fr|L)/.test(t)); } tPq = now; } vit.textContent = Math.round(Math.abs(p.v) * 3.6); const nr = nomRapport(boite, p.rap); if (nr !== rap.textContent) rap.textContent = nr; tours.style.setProperty('--h', `${Math.round(Math.max(p.reg, boite.ralenti / boite.max) * 100)}%`); tours.classList.toggle('haut', p.reg > 0.92); ped[0].style.setProperty('--h', `${Math.round(p.gaz * 100)}%`); ped[1].style.setProperty('--h', `${Math.round(p.frein * 100)}%`); if (tele.sujet !== dernier) { dessinerSynthe(); dessinerTour(); } }

  function ajouterFil(e) {
    if (e.type === 'info') return; fil.prepend(h('div', { class: e.type }, phraseFil(e))); while (fil.children.length > 4) fil.lastChild.remove();
    if (e.type === 'double' && !manuel) tele?.interet(e.id);
  }

  // ---- Stand ----
  let fEquipe = null, cleCmd = ''; let cleD = ''; const J = {}, zDil = h('div.dilemmes'), zEtat = h('div'), zInfos = h('div'), zCmd = h('div'), zJournal = h('div');
  stand.append(zEtat, zDil, zCmd, zInfos, zJournal);
  const mT = {};
  /** Le réservoir suffit-il jusqu'au prochain bivouac (ou l'arrivée) ? */
  function autonomie(m, f, b) { const plan = app.meta.plan ?? app.meta.inscription?.plan, l = plan ? M.besoinEssence(app.route, plan, f, m.s, b?.s ?? app.route.total) : 0; return l ? echelle('autonomie', m.e.fuel / Math.max(1, l), { nom: 'Carburant', aide: `${Math.round(m.e.fuel)} L restants. Comparé au besoin jusqu’${b ? 'au prochain bivouac' : 'à l’arrivée'}.` }) : echelle('carburant', m.e.fuel / f.res); }
  /** Temps qu'il fait, puis ce que le ciel réserve aux prochains secteurs. */
  function devant(m, k) {
    const S = app.route.secteurs, ici = temps(meteo(app.route, m.s, app.heureCourse(), mT)), nuit = mT.nuit > 0.5, L = S.slice(k + 1, k + 5).map((q) => ({ q, p: previsions(app, q) })), b = bulletin(app.route, (i) => previsions(app, S[i]), k + 1)[0];
    return [h('h3', {}, 'Météo'), h('p.rang.meteo-ici', {}, iconeMeteo(ici, nuit), `${nomTemps(ici, nuit)}, ${mot('temperature', mT.temp)}${mT.humide > 0.35 && ici.id !== 'mouille' ? ', sol mouillé' : ''}${((v) => v && `, ${v}`)(ventRoute(app.route, mT, m.s, Math.min(m.s + 5000, app.route.total)))}${mT.alt > HAUT ? `. Haut plateau, ${Math.round(mT.alt / 100) * 100} m` : ''}`), L.length > 0 && bandeMeteo(L.map(({ q, p }) => ({ titre: vers(p.hp), T: p.T, nuit: p.nuit, texte: p.T.gene ? p.T.nom : mot('temperature', p.temp), aide: `Secteur ${q.i + 1}, ${q.nom}\n${phrase(p)}\nPrévision ${mot('confiance', p.confiance)}` }))),
      h('p.petit.muet', {}, b ? `Prochain mauvais temps : ${b.T.nom.toLowerCase()} ${mot('pluie', b.risque)} vers ${vers(b.hp)}, secteur ${b.i0 + 1}.` : 'Aucun mauvais temps annoncé d’ici l’arrivée.')].filter(Boolean);
  }
  /** Concurrents juste devant et juste derrière au chrono : écart, évolution récente, situation. C'est contre eux que se jouent les choix. */
  const passe = []; app.on('live', () => { const L = app.live; if (L.T - (passe.at(-1)?.T ?? -1e9) < 60 && L.T >= (passe.at(-1)?.T ?? 0)) return; if (L.T < (passe.at(-1)?.T ?? 0)) passe.length = 0; passe.push({ T: L.T, e: new Map(L.cl.map((r) => [r.id, r.e])) }); while (passe.length > 16) passe.shift(); });
  function rivaux() {
    const L = app.live, id = app.meta.monId, k = L?.cl.findIndex((r) => r.id === id) ?? -1; if (k < 0 || L.cl[k].e === null || app.moi.etat === 'attente') return []; const moi = L.cl[k], av = passe[0], M0 = av?.e.get(id);
    const ligne = (r) => { const d = r.e - moi.e, d0 = av && av.e.get(r.id) !== null && M0 !== null && L.T - av.T > 300 ? av.e.get(r.id) - M0 : null, v0 = d0 === null ? 0 : Math.abs(d) - Math.abs(d0), sens = r.fin ? '' : d0 === null || Math.abs(v0) < 20 ? 'écart stable' : v0 < 0 ? 'se rapproche' : 's’éloigne'; return h('li', {}, h('i', { style: `background:${v(r.id).couleur}` }), h('span', {}, h('b', {}, v(r.id).nom), h('span.muet.petit', {}, ` ${v(r.id).modele}, ${r.fin ? 'arrivé' : r.et === 2 ? OPS[r.op].toLowerCase() : `pneus ${PNEUS[r.pn].nom.toLowerCase()}`}`)), h('span.petit', {}, `${Math.abs(d) < 60 ? 'moins d’une minute' : Math.abs(d) < 90 ? '1 min' : minutes(Math.abs(d))} ${d < 0 ? 'devant' : 'derrière'}${sens ? `, ${sens}` : ''}`)); };
    return [h('h3', {}, `Rivaux proches, tu es ${k ? `${k + 1}e` : 'en tête'}`), h('ul.rivaux', {}, L.cl.slice(Math.max(0, k - 2), k + 3).filter((r) => r.id !== id && r.e !== null).map(ligne))];
  }
  /** Risque de faute du moment, avec ce qui l'augmente. */
  function risque(f, m) {
    const n = M.niveauRisque(M.risqueSortie(f, m.e, m.al, m.c, m.dens)), l = M.causesRisque(f, m.e, m.c, m.dens);
    return h('p.petit', {}, h(`span.risque.r${n}`, {}, `Risque de faute ${RISQUES[n].nom}`), l.length ? ` : ${l.join(', ')}` : '');
  }
  /** La consigne météo retient-elle le pilote en ce moment ? */
  const baisse = (m) => { const plan = app.meta.plan ?? app.meta.inscription?.plan; return !!plan?.regles.meteo && m.etat === 'course' && M.mauvaisTemps(m.c); };
  function dessinerStand() {
    const m = app.moi; stand.hidden = app.meta.monId === null || !m; el.classList.toggle('avec-stand', !stand.hidden); if (stand.hidden) return; 
    const s = app.meta.inscription?.setup; if (!s) return; const f = (fEquipe ??= fiche(s)), e = m.e, R = app.route, km = m.s / 1000, prochain = R.bivouacs.find((b) => b.s > m.s), k = Math.min(app.route.secteurs.length - 1, Math.floor(m.s / R.secteurs[0].s1)), jy = J.el?.scrollTop ?? 0;
    const etat = m.etat === 'arret' ? `${m.op.attente > app.T ? 'Attend son tour au bivouac' : OPS[m.op.genre]} : repart dans ${minutes(m.op.fin - app.T)}` : m.etat === 'fini' ? 'Arrivé !' : m.etat === 'attente' ? `Départ dans ${minutes(m.tDepart - app.T)}` : m.stop ? `Va s’arrêter : ${OPS[m.stop.genre].toLowerCase()}` : m.demande ? 'S’arrête dès que possible' : m.dens > 0.25 ? 'Dans la poussière d’un concurrent' : m.bloque !== null ? `Bloqué derrière ${v(m.bloque).nom}` : 'Roule à son rythme';
    const ordre = (o) => app.envoyer({ t: 'ordre', ...o }), arretOk = m.etat === 'course' && !m.stop && !m.demande;
    J.el = h('div.journal', {}, [...m.journal].reverse().map((j) => h('div', {}, h('span.muet', {}, `${heure(app.meta.heureDepart + j.t / 3600)} km ${Math.round(j.s / 1000)} `), j.txt)));
    zEtat.replaceChildren(h('h3', {}, 'Mon équipe'), h('p', {}, h('b', {}, etat)),
      h('p.petit.muet', {}, `Secteur ${k + 1}, km ${Math.round(km)}. ${prochain ? `Bivouac ${prochain.nom} dans ${Math.round((prochain.s - m.s) / 1000)} km${((n) => (n ? `, ${n} voiture${n > 1 ? 's' : ''} à l’arrêt là-bas` : ''))(app.live?.cl.filter((r) => r.et === 2 && r.op === 'bivouac' && Math.abs(r.s - prochain.s) < 400).length)}.` : 'Dernière ligne droite avant l’arrivée.'} `));
    zInfos.replaceChildren(h('h3', {}, 'État de la voiture'),
      autonomie(m, f, prochain), echelle('usure', e.usure, { nom: `Pneus ${PNEUS[e.pneu].nom}`, aide: `Pression ${M.PRESSIONS[e.pr].nom.toLowerCase()}. Usés, ils glissent et crèvent davantage.` }), echelle('fatigue', e.fatigue, { nom: 'Pilote', aide: 'Un pilote fatigué est plus lent et fait des fautes.' }), risque(f, m),
      ...M.ORGANES.map((o) => echelle('degats', e.dmg[o.id], { nom: o.nom.split(' ')[0], aide: `${o.nom}. Effet des dégâts : ${o.effet}.` })), h('p.petit.muet', {}, `${e.secours} roue${e.secours > 1 ? 's' : ''} de secours. Trains en stock : ${PNEUS.map((p, i) => e.stock[i] && `${e.stock[i]} ${p.nom.toLowerCase()}`).filter(Boolean).join(', ') || 'aucun'}.`), ...rivaux(), ...devant(m, k)); const cd = cleDilemmes(app); if (cd !== cleD) { cleD = cd; zDil.replaceChildren(...cartesDilemmes(app)); }
    zJournal.replaceChildren(h('h3', {}, 'Journal de bord'), J.el); J.el.scrollTop = jy;
    const cle = JSON.stringify([m.al, m.ordre, arretOk, m.demande, duree_, m.etat === 'fini', baisse(m)]); if (cle === cleCmd) return; cleCmd = cle;
    zCmd.replaceChildren(h('h3', {}, 'Allure'), boutonsAllure(m.al, (al) => ordre({ type: 'allure', al, duree: duree_ }), m.etat === 'fini'), baisse(m) ? h('p.petit.muet', {}, 'Allure baissée par ta consigne de mauvais temps.') : '',
      h('div.segment', { style: 'margin-top:8px' }, [['secteur', 'Ce secteur'], ['course', 'Jusqu’à l’arrivée']].map(([a, n]) => h('button', { 'aria-pressed': duree_ === a, onclick: () => { duree_ = a; dessinerStand(); } }, n))), m.ordre ? h('button.discret.petit', { onclick: () => ordre({ type: 'allure', al: null }) }, 'Revenir au plan') : '',
      h('h3', {}, 'S’arrêter maintenant'), h('div.rang', {}, h('button', { disabled: !arretOk, onclick: () => ordre({ type: 'arret', genre: 'mecanique' }), bulle: 'Remet les organes très abîmés en état de rouler, et répare la pièce qui a lâché s’il y en a une. Bien plus lent qu’au bivouac.' }, 'Réparer'), h('button', { disabled: !arretOk, onclick: () => ordre({ type: 'arret', genre: 'repos' }), bulle: 'L’équipage se repose au bord du chemin.' }, `Pause ${INCIDENTS.repos.base / 60} min`), m.demande && h('button.discret', { onclick: () => ordre({ type: 'annuler' }) }, 'Annuler')),
      h('p', {}, h('button', { style: 'width:100%', onclick: () => app.aller('preparer') }, 'Revoir la stratégie')));
  }

  function dessinerApercu() {
    const insc = app.meta.phase === 'inscription'; apercu.hidden = !insc; if (!insc) return;
    apercu.replaceChildren(h('h2', {}, 'Survol du parcours'), h('p.muet', {}, `De ${app.route.depart} à ${app.route.arrivee}. La retransmission commencera au départ.`), h('div.rang', {}, h('button.fort', { onclick: () => app.aller('preparer') }, 'Préparer ma voiture'), h('button', { onclick: () => tele?.survolSuivant() }, 'Autre endroit')));
  }
  app.on('nouvelle', () => { cible = null; manuel = false; dernier = null; fEquipe = null; ouvrir(''); fil.replaceChildren(); tele?.nouvelle(); });
  app.on('course', () => { fEquipe = null; if (app.vue === 'direct') tout(); if (!fil.children.length) app.meta.fil.filter((e) => e.type !== 'info').slice(-5).forEach(ajouterFil); });
  app.on('live', () => { if (app.vue === 'direct') { dessinerTour(); dessinerSynthe(); dessinerVolets(); } }); app.on('moi', () => { if (app.vue === 'direct') { dessinerStand(); dessinerVolets(); } }); app.on('evt', (e) => { ajouterFil(e); if (app.vue === 'direct') dessinerVolets(); }); app.on('son', () => app.vue === 'direct' && dessinerCams());
  function tout() { el.dataset.volet ??= ''; dessinerVolets(); if (el.dataset.volet === 'fil') histoire.rendre(); dessinerCams(); dessinerTour(); dessinerSynthe(); dessinerStand(); dessinerApercu(); }
  return {
    montrer() { tout(); if (tele) tele.demarrer(); else chargement ??= import('/scene/tele.js').then(({ Tele }) => { tele = new Tele(canvas, app, surImage); app.tele = tele; if (manuel) tele.cible = cible; if (app.vue === 'direct') tele.demarrer(); tout(); }).catch((e) => { console.error(e); el.append(h('div.hud.apercu', {}, 'La vue 3D n’a pas pu démarrer sur cet appareil. Le classement et la stratégie restent disponibles.')); }); },
    cacher() { tele?.arreter(); },
  };
}
