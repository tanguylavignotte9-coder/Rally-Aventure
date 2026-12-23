// Préparer (avant) / Stratégie (pendant) : le parcours et le plan de course lus ensemble, puis voiture, équipage et simulateur.
import { h, duree, minutes, heure, pc } from '/util.js';
import * as C from '/shared/catalog.js';
import * as M from '/shared/model.js';
import { COURSE, RESERVE, BORNES, RISQUES } from '/shared/regles.js';
import { estimer, planConseille } from '/shared/estimate.js';
import { SURFACES, SECTEURS_PAR_ETAPE } from '/shared/route.js';
import { camembert, melangeSurfaces, boutonsAllure } from './graphes.js';
import { frise } from './frise.js';
import { previsions, conseils as avis, difficulte, lieuEtape } from './secteur.js';

const STYLES = { prudent: ['Prudent', 'Finir sans casse, pour découvrir.'], equilibre: ['Équilibré', 'Bon rythme, arrêts réguliers.'], attaque: ['Attaque', 'Viser la victoire, avec des risques.'] };

export function vuePreparer(el, app) {
  let setup, plan, style = 'equilibre', couleur = '#e63946', equipe = '', est = null, minuteur = 0, modifie = false, conseils = null, travail = 0, page = 'plan', etape = 0, vu = -1, tEst = 0, modele = '';
  const gauche = h('div'), resume = h('aside'), zFrise = h('div.panneau.frise'), zEtape = h('div'), action = h('div.action'); el.append(h('div.large.prep', {}, gauche, resume), action);
  new ResizeObserver(() => dessinerFrise()).observe(zFrise);
  const enCourse = () => app.meta.phase !== 'inscription', route = () => app.route, cle = () => `prep-${app.meta.seed}`;
  /** Plus rien à régler : pas inscrit à la course en cours, ou déjà arrivé. */
  const absent = () => enCourse() && (!app.moi || app.moi.etat === 'fini');
  const secteurActuel = () => (app.moi ? Math.min(route().secteurs.length - 1, Math.floor(app.moi.s / route().secteurs[0].s1)) : -1);

  function charger() {
    const i = app.meta.inscription; let b = null; try { b = JSON.parse(localStorage.getItem(cle())); } catch { /* brouillon illisible */ }
    const src = i ?? b; modele = '';
    setup = C.nettoyerSetup(src?.setup ?? C.SETUP_DEFAUT); couleur = src?.couleur ?? couleur; equipe = src?.equipe ?? '';
    plan = src?.plan ? M.nettoyerPlan(route(), app.meta.plan ?? src.plan) : planConseille(route(), C.fiche(setup), setup, style, { heureDepart: app.heureDepart() });
    if (!src?.plan) modele = JSON.stringify(plan);
    conseils = null; modifie = false;
  }
  function contexte() {
    const o = { heureDepart: app.heureDepart(), maintenant: app.heureDepart() };
    if (enCourse() && app.moi) Object.assign(o, { etat: app.moi.e, s0: app.moi.s, t0: app.T || 0, maintenant: app.heureCourse() });
    return o;
  }
  /** Heure de passage à l'entrée d'un secteur : réelle s'il est derrière, sinon celle du simulateur. Sert aussi à la page Parcours. */
  app.passage = (i) => {
    const hd = app.heureDepart(); if (!setup || (enCourse() && !app.moi)) return hd + (route().secteurs[i].s0 / route().total) * COURSE.dureeVisee;
    const reel = i ? app.moi?.passages[i - 1] : 0; if (enCourse() && reel !== undefined) return hd + (reel + app.moi.tDepart) / 3600;
    est ??= calculer(); const q = est.secteurs.find((x) => x.i === i); return hd + (q ? q.tDeb : 0) / 3600;
  };
  const calculer = (s = setup, p = plan) => { const r = estimer(route(), C.fiche(s), s, p, contexte()); if (enCourse() && app.moi) r.course = r.total - app.moi.tDepart; else r.course = r.total; return r; };
  function change(redessine = true) {
    modifie = true; conseils = null; travail++;
    if (!enCourse()) localStorage.setItem(cle(), JSON.stringify({ setup, plan, couleur, equipe }));
    if (redessine) dessiner(); clearTimeout(minuteur); minuteur = setTimeout(estimerTout, 180); dessinerResume();
  }

  function estimerTout() { est = calculer(); tEst = app.T || 0; dessinerResume(); dessinerFrise(); majTemps(); }

  // ---- Colonne de gauche ----
  const choix = (x, actif, prix, clic, extra) => h('button.choix', { type: 'button', 'aria-pressed': actif, onclick: clic }, h('div.t', {}, h('span', {}, x.nom), h('span.prix', {}, `${prix} k€`)), h('p', {}, x.desc), extra);
  const AIDE = { Voiture: 'voitures', Équipement: 'equipement', Équipage: 'equipage', Pneus: 'pneus', 'Plan de course': 'consignes' };
  const bloc = (n, t, note, ...c) => h('section.etape', {}, h('header', {}, h('h2', {}, n ? `${n}. ${t}` : t), note && h('span.muet', {}, note), h('button.discret.aide-wiki.pousse', { type: 'button', onclick: () => app.wiki(AIDE[t]), 'aria-label': `${t} : ouvrir le wiki` }, 'En savoir plus')), ...c);

  function dessiner() {
    if (!app.route || !setup) return; const y = el.scrollTop, bl = [], R = route();
    if (absent()) {
      const [titre, texte] = app.moi ? ['Tu es arrivé !', `Temps de course : ${duree(app.moi.passages.at(-1))}. Il n’y a plus rien à régler.`] : ['La course est partie', 'Tu n’es pas inscrit à celle-ci. Suis-la en direct ou étudie le parcours : les inscriptions rouvriront pour la prochaine.'];
      gauche.replaceChildren(h('h2', {}, titre), h('p.muet', {}, texte), h('div.rang', {}, h('button.fort', { onclick: () => app.aller('direct') }, 'Voir le direct'), h('button', { onclick: () => app.aller('parcours') }, 'Voir le parcours'))); resume.hidden = action.hidden = true; return;
    }
    resume.hidden = action.hidden = false;
    const garage = !enCourse() && page === 'voiture';
    bl.push(h('header.entete', {}, h('div', {}, h('h1', {}, `${R.depart} → ${R.arrivee}`), h('p.muet', {}, `${Math.round(R.total / 1000)} km, ${R.bivouacs.length + 1} étapes, départ à ${heure(app.heureDepart())}. ${enCourse() ? 'Modifie ce qui reste à parcourir, puis transmets.' : 'Tout est déjà rempli avec un choix raisonnable : ajuste ce que tu veux, puis inscris-toi.'}`)),
      !enCourse() && h('div.segment.pages', { role: 'group', 'aria-label': 'Partie à régler' }, [['plan', 'Parcours et plan'], ['voiture', 'Voiture et équipage']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': page === k, onclick: () => { page = k; dessiner(); el.scrollTop = 0; } }, n)))));
    if (garage) {
      bl.push(terrain());
      bl.push(bloc(1, 'Voiture', null, h('div.cartes', {}, C.VEHICULES.map((v) => choix(v, setup.vehicule === v.id, v.cout, () => { setup.vehicule = v.id; change(); }, [h('p', {}, `${v.type} · ${Math.round(v.kw * 1.36)} ch · ${v.masse} kg · ${Math.round(v.vmax * 3.6)} km/h`), h('ul', {}, v.plus.map((t) => h('li.plus', {}, t)), v.moins.map((t) => h('li.moins', {}, t)))])))));
      bl.push(bloc(2, 'Équipement', null, C.CLES_OPTIONS.map((k) => { const o = C.OPTIONS[k], a = o.choix.find((c) => c.id === setup[k]); return h('div.ligneopt', {}, h('b', {}, o.nom), h('div.segment', { role: 'group', 'aria-label': o.nom }, o.choix.map((c) => h('button', { type: 'button', 'aria-pressed': c === a, onclick: () => { setup[k] = c.id; change(); } }, `${c.nom}${c.cout ? ` · ${c.cout}` : ''}`))), h('p', {}, a.desc, C.effets(a) && ` Effets : ${C.effets(a)}.`)); }),
        h('div.ligneopt', {}, h('b', {}, 'Roues de secours'), compteur(setup.secours, 0, RESERVE.secoursMax, (v) => { setup.secours = v; change(); }), h('p', {}, `${RESERVE.secoursCout} k€ et ${RESERVE.secoursKg} kg pièce. Sans roue de secours, une crevaison coûte environ ${minutes(M.dureeIncident('meche', C.fiche(setup)))} au lieu de ${minutes(M.dureeIncident('crevaison', C.fiche(setup)))}. Elles sont remplacées à chaque arrêt au bivouac.`))));
      bl.push(bloc(3, 'Équipage', null, h('h3', { style: 'margin:0 0 8px' }, 'Pilote'), h('div.cartes', {}, C.PILOTES.map((p) => choix(p, setup.pilote === p.id, p.cout, () => { setup.pilote = p.id; change(); }))), h('h3', { style: 'margin:16px 0 8px' }, 'Copilote'), h('div.cartes', {}, C.COPILOTES.map((p) => choix(p, setup.copilote === p.id, p.cout, () => { setup.copilote = p.id; change(); })))));
      bl.push(bloc(4, 'Pneus', `${RESERVE.trainCout} k€ le train de rechange, à monter aux bivouacs`, h('div.panneau', {}, C.PNEUS.map((p) => h('div.ligneopt', {}, h('b', {}, p.nom), h('div.rang', {}, compteur(setup.stock[p.id], 0, RESERVE.trainsMax, (v) => { setup.stock[p.id] = v; change(); }), h('label.rang', {}, h('input', { type: 'radio', name: 'pd', checked: setup.pneuDepart === p.id, onchange: () => { setup.pneuDepart = p.id; change(); }, style: 'min-height:0;width:18px;height:18px' }), 'monté au départ')), h('p', {}, p.desc))))));
    } else bl.push(bloc(0, 'Plan de course', enCourse() ? null : 'Choisis un style : le plan complet se remplit, puis affine étape par étape.',
      h('div.cartes.styles', {}, Object.entries(STYLES).map(([k, [n, d]]) => h('button.choix', { type: 'button', 'aria-pressed': style === k && JSON.stringify(plan) === modele, onclick: () => { style = k; const r = plan.regles.duel; plan = planConseille(route(), C.fiche(setup), setup, k, { heureDepart: app.heureDepart() }); plan.regles.duel = r; modele = JSON.stringify(plan); change(); } }, h('div.t', {}, n), h('p', {}, d)))),
      zFrise, zEtape), regles());
    gauche.replaceChildren(...bl); if (!garage) { dessinerFrise(); dessinerEtape(); } el.scrollTop = y;
  }
  /** Ce que le parcours demande à la voiture, rappelé au moment de la choisir. */
  function terrain() {
    const S = route().secteurs, surf = SURFACES.map((_, i) => S.reduce((t, q) => t + q.surf[i], 0) / S.length), m = S.map((q) => previsions(app, q)), nb = (f) => S.filter(f).length, sect = (n) => `${n} secteur${n > 1 ? 's' : ''} sur ${S.length}`;
    return h('div.panneau.demande', {}, camembert(surf, { taille: 96 }), h('div', {}, h('h3', {}, 'Ce que le parcours demande'), h('ul', {}, ...[
      [nb((q) => m[q.i].nuit), 'de nuit : l’éclairage compte'], [nb((q) => m[q.i].risque > 0.45), 'avec pluie possible : pense aux pneus Boue'], [nb((q) => q.rough > 0.45), 'cassants : suspension et pneus solides'], [nb((q) => q.surf[0] > 0.35), 'très sableux : puissance et pneus Sable'],
    ].filter(([n]) => n).map(([n, t]) => h('li', {}, h('b', {}, sect(n)), ` ${t}.`)))));
  }
  function compteur(v, min, max, f) { return h('span.compteur', {}, h('button', { type: 'button', 'aria-label': 'Moins', disabled: v <= min, onclick: () => f(v - 1) }, '−'), h('b', {}, String(v)), h('button', { type: 'button', 'aria-label': 'Plus', disabled: v >= max, onclick: () => f(v + 1) }, '+')); }
  function regles() {
    const r = plan.regles, L = (nom, k, min, max, aide) => { const b = h('b', {}, `${r[k]} %`); return h('div.ligneopt', {}, h('b', {}, nom), h('div.rang', {}, h('input', { type: 'range', min, max, step: 5, value: String(r[k]), 'aria-label': nom, style: 'flex:1', oninput: (e) => { r[k] = +e.target.value; b.textContent = `${r[k]} %`; change(false); } }), b), h('p', {}, aide)); };
    return h('section.panneau', {}, h('h3', {}, 'Consignes automatiques'), h('p.muet.petit', {}, 'L’équipage les applique aux bivouacs réglés sur « Auto », même quand tu n’es pas là.'),
      L('Changer les pneus à', 'pneus', ...BORNES.pneus, 'Usure à partir de laquelle on remplace le train.'), L('Réparer à', 'reparer', ...BORNES.reparer, 'Dégâts de l’organe le plus abîmé.'), L('Se reposer à', 'repos', ...BORNES.repos, 'Fatigue du pilote. Le repos se fait pendant les réparations.'), L('Arrêt d’urgence à', 'urgence', ...BORNES.urgence, 'Au-delà, réparation immédiate au bord du chemin.'),
      h('div.ligneopt', {}, h('b', {}, 'Voiture plus rapide derrière'), h('div.segment', {}, [['fairplay', 'Laisser passer vite'], ['defendre', 'Défendre']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': r.duel === k, onclick: () => { r.duel = k; change(); } }, n))), h('p', {}, r.duel === 'fairplay' ? 'Moins de temps et de risques perdus en bagarre.' : 'Le pilote garde sa trajectoire bien plus longtemps, avec plus de risque de contact.')));
  }
  const sel = (v, opts, f, off, nom) => h('select', { disabled: off, 'aria-label': nom, onchange: (e) => { f(e.target.value); change(); } }, opts.map(([k, n]) => h('option', { value: String(k), selected: String(k) === String(v) }, n)));
  /** Le parcours et le plan sur le même axe : c'est la vue d'ensemble et la navigation entre étapes. */
  function dessinerFrise() {
    const L = zFrise.clientWidth - 24; if (!plan || L < 100 || absent()) return; if (!est) est = calculer();
    zFrise.replaceChildren(frise({ route: route(), est, plan, f: C.fiche(setup), meteo: route().secteurs.map((q) => previsions(app, q)), depart: app.heureDepart(), etape, ici: enCourse() ? secteurActuel() : -1, pos: enCourse() ? app.moi.s : null, largeur: L, choisir: (i) => allerEtape(Math.floor(i / SECTEURS_PAR_ETAPE), i) }));
  }
  function allerEtape(k, i = -1) { etape = Math.max(0, Math.min(route().bivouacs.length, k)); dessinerFrise(); dessinerEtape(i); }
  app.reglerSecteur = (i) => { page = 'plan'; vu = secteurActuel(); etape = Math.floor(i / SECTEURS_PAR_ETAPE); app.aller('preparer'); if (absent()) return; dessinerEtape(i); zEtape.scrollIntoView({ block: 'start' }); };

  /** Une étape : ses secteurs, avec ce qui les attend et leurs réglages, puis le bivouac qui la termine. */
  function dessinerEtape(vise = -1) {
    const R = route(), S = R.secteurs.slice(etape * SECTEURS_PAR_ETAPE, (etape + 1) * SECTEURS_PAR_ETAPE), ici = secteurActuel(), n = R.bivouacs.length;
    zEtape.replaceChildren(h('div.rang.titre-etape', {}, h('button', { type: 'button', 'aria-label': 'Étape précédente', disabled: etape === 0, onclick: () => allerEtape(etape - 1) }, '←'), h('h2', {}, `Étape ${etape + 1} : ${lieuEtape(R, etape - 1)} → ${lieuEtape(R, etape)}`), h('button', { type: 'button', 'aria-label': 'Étape suivante', disabled: etape === n, onclick: () => allerEtape(etape + 1) }, '→')),
      h('div.secteurs', {}, S.map((q) => carteSecteur(q, enCourse() && q.i < ici, enCourse() && q.i === ici, q.i === vise))), etape < n ? carteBivouac(R.bivouacs[etape], ici) : h('p.muet', {}, `Arrivée à ${R.arrivee}.`)); majTemps();
  }
  function carteSecteur(q, passe, ici, vise) {
    const p = plan.secteurs[q.i], m = previsions(app, q);
    return h('article.panneau.secteur' + (passe ? '.passe' : '') + (ici ? '.ici' : '') + (vise ? '.vise' : ''), {},
      h('div', {}, h('h3', {}, `${q.i + 1}. ${q.nom}`), h('p.petit', {}, difficulte(q.difficulte), ` ${q.terrain.map((t) => t.nom.toLowerCase()).join(', ')}`)), melangeSurfaces(q),
      h('p.petit', {}, `${Math.round((q.s1 - q.s0) / 1000)} km, ${q.deniv} m de montée, ${q.virages || 'aucun'} virage${q.virages > 1 ? 's' : ''} serré${q.virages > 1 ? 's' : ''}, ${q.dangers} dangers dont ${q.dangers3} majeurs.`),
      h('p.petit', {}, `${m.nuit ? 'Nuit' : 'Jour'}, ${m.temp} °C, pluie ${pc(m.risque)}.`), h('ul.petit', {}, avis(q, m).map((c) => h('li', {}, c))),
      h('div.reglages', {}, h('div', { 'data-q': q.i }, passe ? h('span.muet', {}, 'Déjà parcouru') : ''), h('div.rang', {}, boutonsAllure(p.al, (k) => { p.al = k; change(); }, passe), sel(p.pr, M.PRESSIONS.map((x, k) => [k, `Pression ${x.nom.toLowerCase()}`]), (v) => (p.pr = +v), passe, `Pression, secteur ${q.i + 1}`)),
        h('button.discret.petit', { type: 'button', onclick: () => app.voirSecteur(q.i) }, 'Carte et roadbook')));
  }
  function carteBivouac(b, ici) {
    const p = plan.bivouacs[b.i], off = enCourse() && b.secteur <= ici, o = off || p.arret === 'non';
    return h('div.panneau.bivouac' + (off ? '.passe' : ''), {}, h('div', {}, h('h3', {}, `Bivouac ${b.nom}`), h('p.petit.muet', { 'data-b': b.i }, off ? 'Déjà passé' : '')),
      h('div.rang', {}, sel(p.arret, [['auto', 'Arrêt : auto'], ['oui', 'Arrêt : oui'], ['non', 'Ne pas s’arrêter']], (v) => (p.arret = v), off, 'Arrêt'), sel(p.plein, [['auto', 'Essence : auto'], [50, 'Essence à 50 %'], [75, 'Essence à 75 %'], [100, 'Plein']], (v) => (p.plein = v === 'auto' ? v : +v), o, 'Essence'),
        sel(p.pneu, [['auto', 'Pneus : auto'], ['garder', 'Garder les pneus'], ...C.PNEUS.map((x) => [x.id, `Pneus ${x.nom}`])], (v) => (p.pneu = v), o, 'Pneus'), sel(p.reparer, [['auto', 'Réparer : auto'], ['non', 'Ne pas réparer'], ['rapide', 'Réparation rapide'], ['complet', 'Réparation complète']], (v) => (p.reparer = v), o, 'Réparations'),
        sel(p.repos, [['auto', 'Repos : auto'], [0, 'Sans repos'], [20, 'Repos 20 min'], [40, 'Repos 40 min'], [60, 'Repos 1 h'], [90, 'Repos 1 h 30'], [120, 'Repos 2 h']], (v) => (p.repos = v === 'auto' ? v : +v), o, 'Repos')));
  }
  function majTemps() {
    if (!est) return; const hd = app.heureDepart();
    for (const x of zEtape.querySelectorAll('[data-q]')) { const q = est.secteurs.find((y) => y.i === +x.dataset.q); if (q) x.replaceChildren(h('b', {}, heure(app.passage(q.i))), `, ${Math.round(q.vmoy * 3.6)} km/h, `, h(`span.risque.r${q.risque}`, {}, `risque ${RISQUES[q.risque].nom}`)); }
    for (const x of zEtape.querySelectorAll('[data-b]')) { const b = route().bivouacs[+x.dataset.b]; if (enCourse() && b.secteur <= secteurActuel()) continue; const a = est.arrets.find((q) => q.b === b.i); x.textContent = a ? `${heure(hd + a.t / 3600)}, arrêt de ${minutes(a.duree)} : ${detailArret(a)}` : 'Pas d’arrêt prévu'; }
  }
  const detailArret = (a) => [a.op.litres > 0 && `${Math.round(a.op.litres)} L`, a.op.pneu >= 0 && `pneus ${C.PNEUS[a.op.pneu].nom.toLowerCase()}`, a.detail.reparation > 0 && `réparations ${minutes(a.detail.reparation)}`, a.op.repos > 0 && `repos ${a.op.repos} min`].filter(Boolean).join(', ') || 'contrôle rapide';

  // ---- Colonne de droite ----
  function dessinerResume() {
    if (!setup) return; const cout = C.coutSetup(setup), reste = C.BUDGET - cout, inscrit = !!app.meta.inscription, out = [];
    if (!enCourse()) out.push(h('div.panneau', {}, h('div.rang', {}, h('h3', {}, 'Budget'), h('b.pousse', { style: reste < 0 ? 'color:var(--grave)' : '' }, reste < 0 ? `Dépassé de ${-reste} k€` : `Reste ${reste} k€`)), h('div.barre', { style: 'margin-top:8px' }, h('i', { style: `width:${Math.min(100, (100 * cout) / C.BUDGET)}%;${reste < 0 ? 'background:var(--grave)' : ''}` }))));
    if (est) {
      const al = est.alertes.filter((a, i, l) => l.findIndex((b) => b.txt === a.txt) === i).sort((a, b) => b.niveau - a.niveau), hd = app.heureDepart(), arr = hd + est.total / 3600;
      out.push(h('div.panneau', {}, h('span.muet', {}, enCourse() ? 'Temps total prévu à l’arrivée' : 'Temps de course estimé'), h('div.gros', {}, duree(est.course)), h('div.stats', { style: 'margin:14px 0' }, ...[[`${heure(arr)}${arr >= 48 ? ' (J+2)' : arr >= 24 ? ' (J+1)' : ''}`, 'arrivée'], [duree(est.tempsArret), `à l’arrêt, ${est.arrets.length} bivouac${est.arrets.length > 1 ? 's' : ''}`], [est.crevaisons.toFixed(1).replace('.', ','), 'crevaisons probables'], [est.sorties.toFixed(1).replace('.', ','), 'sorties de route probables'], [`${Math.round(((route().total - (app.moi?.s ?? 0)) / 1000 / (est.total - (enCourse() ? app.T : 0))) * 3600)} km/h`, 'moyenne avec arrêts']].map(([a, b]) => h('div', {}, h('b', {}, a), h('span', {}, b)))),
        h('ul.alertes', {}, al.length ? al.slice(0, 5).map((a) => h(`li.n${a.niveau}`, {}, a.txt)) : h('li.n0', {}, 'Plan cohérent, aucun point critique.'), al.length > 5 && h('li.muet', {}, `et ${al.length - 5} autres alertes`))));
    } else out.push(h('div.panneau.muet', {}, 'Calcul de la stratégie…'));
    out.push(panneauConseils());
    if (enCourse()) out.push(envoi(reste, inscrit));
    else {
      const nom = h('input', { value: equipe, maxlength: '24', placeholder: app.meta.moi || 'Nom d’équipe', 'aria-label': 'Nom d’équipe', style: 'flex:1;min-width:0', oninput: (e) => { equipe = e.target.value; } });
      out.push(h('div.panneau', {}, h('div.rang', {}, nom, h('input', { type: 'color', value: couleur, 'aria-label': 'Couleur de la voiture', onchange: (e) => { couleur = e.target.value; } })),
        h('div.rang', { style: 'margin-top:12px' }, envoi(reste, inscrit), inscrit && h('button.discret', { onclick: () => app.envoyer({ t: 'desinscrire' }) }, 'Se retirer')),
        inscrit && h('p.petit', {}, modifie ? '▲ Changements non enregistrés.' : '✔ Inscription enregistrée. Modifiable jusqu’au départ.')));
      if (app.meta.inscrits.length) out.push(h('div.panneau', {}, h('h3', {}, 'Au départ'), app.meta.inscrits.map((i) => h('div.rang', { style: 'margin-top:6px' }, h('i', { style: `width:12px;height:12px;border-radius:3px;background:${i.couleur}` }), i.equipe, i.equipe !== i.joueur && h('span.muet', {}, i.joueur))), h('p.petit.muet', {}, `${COURSE.bots} équipes gérées par l’ordinateur complètent la grille.`)));
    }
    resume.replaceChildren(...out); action.replaceChildren(h('span', {}, h('b', {}, est ? duree(est.course) : '…'), h('span.muet.petit', {}, enCourse() ? 'temps prévu' : reste < 0 ? `dépassé de ${-reste} k€` : `reste ${reste} k€`)), envoi(reste, inscrit));
  }
  /** Bouton principal, dans la colonne et dans la barre du bas sur téléphone. */
  const envoi = (reste, inscrit) => (enCourse() ? h('button.fort', { disabled: !modifie, onclick: () => { app.envoyer({ t: 'plan', plan }); modifie = false; dessinerResume(); } }, modifie ? 'Transmettre le plan' : 'Plan transmis')
    : h('button.fort', { style: 'flex:1', disabled: reste < 0, onclick: inscrire }, reste < 0 ? 'Budget dépassé' : inscrit ? (modifie ? 'Enregistrer' : 'Mettre à jour l’inscription') : 'S’inscrire à la course'));
  function inscrire() { app.envoyer({ t: 'inscrire', setup, plan, couleur, equipe: equipe || app.meta.moi }); modifie = false; }

  // ---- Conseiller : essaie des variantes et garde celles qui font gagner du temps ----
  function panneauConseils() {
    const p = h('div.panneau', {}, h('h3', {}, 'Trouver des améliorations'));
    if (!conseils) p.append(h('p.muet.petit', {}, 'Essaie des dizaines de variantes et montre les meilleures, avec le gain estimé.'), h('button', { onclick: chercher }, 'Chercher'));
    else if (conseils === 'encours') p.append(h('p.muet', {}, 'Essais en cours…'));
    else if (!conseils.length) p.append(h('ul.alertes', { style: 'margin-top:10px' }, h('li.n0', {}, 'Aucune variante simple ne fait mieux.')), h('p.muet.petit', {}, 'Tu peux encore affiner secteur par secteur.'));
    else p.append(...conseils.map((c) => h('div.conseil', {}, h('span', {}, c.nom, c.note && h('span.muet', {}, h('br'), c.note)), h('b', {}, `−${minutes(c.gain)}`), h('button', { onclick: () => { setup = c.s; plan = c.p; change(); } }, 'Appliquer'))));
    return p;
  }
  function variantes() {
    const V = [], S = (nom, f) => { const s = structuredClone(setup); f(s); if (C.coutSetup(s) <= Math.max(C.BUDGET, C.coutSetup(setup))) V.push({ nom, s, p: plan }); }, P = (nom, f) => { const p = structuredClone(plan); f(p); if (JSON.stringify(p) !== JSON.stringify(plan)) V.push({ nom, s: setup, p }); };
    if (!enCourse()) {
      for (const v of C.VEHICULES) if (v.id !== setup.vehicule) S(`Voiture ${v.nom}`, (s) => (s.vehicule = v.id));
      for (const k of C.CLES_OPTIONS) for (const o of C.OPTIONS[k].choix) if (o.id !== setup[k]) S(`${C.OPTIONS[k].nom} : ${o.nom}`, (s) => (s[k] = o.id));
      for (const x of C.PILOTES) if (x.id !== setup.pilote) S(`Pilote ${x.nom}`, (s) => (s.pilote = x.id));
      for (const x of C.COPILOTES) if (x.id !== setup.copilote) S(`Copilote ${x.nom}`, (s) => (s.copilote = x.id));
      for (const x of C.PNEUS) { if (x.id !== setup.pneuDepart) S(`Partir en pneus ${x.nom}`, (s) => (s.pneuDepart = x.id)); S(`Un train ${x.nom} de plus`, (s) => s.stock[x.id]++); }
    }
    const k0 = Math.max(0, secteurActuel()), R = route(), tous = (f) => (p) => p.secteurs.forEach((q, i) => i >= k0 && f(q, R.secteurs[i]));
    P('Accélérer partout d’un cran', tous((q) => (q.al = Math.min(4, q.al + 1)))); P('Ralentir partout d’un cran', tous((q) => (q.al = Math.max(0, q.al - 1))));
    P('Accélérer sur goudron et terre dure', tous((q, r) => { if (r.surf[4] + r.surf[5] > 0.35) q.al = Math.min(4, q.al + 1); })); P('Ménager la voiture sur les chemins cassants', tous((q, r) => { if (r.rough > 0.42) q.al = Math.max(0, q.al - 1); }));
    P('Pression basse dans le sable', tous((q, r) => { if (r.surf[0] > 0.4) q.pr = 0; })); P('Pression haute sur roche et goudron', tous((q, r) => { if (r.surf[2] + r.surf[5] > 0.55) q.pr = 2; }));
    for (const [k, n] of [['pneus', 'Changer les pneus'], ['reparer', 'Réparer'], ['repos', 'Se reposer']]) for (const d of [-15, 15]) P(`${n} plus ${d < 0 ? 'tôt' : 'tard'} (${Math.max(20, Math.min(95, plan.regles[k] + d))} %)`, (p) => (p.regles[k] = Math.max(20, Math.min(95, p.regles[k] + d))));
    plan.bivouacs.forEach((b, i) => { if (R.bivouacs[i].secteur > k0) { if (b.arret !== 'non') P(`Passer le bivouac ${R.bivouacs[i].nom} sans arrêt`, (p) => (p.bivouacs[i].arret = 'non')); P(`Repos d’une heure à ${R.bivouacs[i].nom}`, (p) => Object.assign(p.bivouacs[i], { arret: 'oui', repos: 60 })); } });
    return V;
  }
  function chercher() {
    const id = ++travail, V = variantes(), base = est ?? calculer(), res = []; conseils = 'encours'; dessinerResume(); let i = 0;
    const lot = () => {
      if (id !== travail) return; const fin = performance.now() + 30;
      while (i < V.length && performance.now() < fin) { const v = V[i++], r = calculer(v.s, v.p), g = base.total - r.total; if (g > 60 && r.pannes <= base.pannes) { const d = C.coutSetup(v.s) - C.coutSetup(setup), n = []; if (d) n.push(d > 0 ? `coûte ${d} k€` : `rend ${-d} k€`); if (r.crevaisons > base.crevaisons + 0.3) n.push('plus de crevaisons'); if (Math.max(...r.secteurs.map((q) => q.apres.max)) > 0.8) n.push('mécanique très sollicitée'); if (Math.max(...r.secteurs.map((q) => q.apres.fatigue)) > 0.85) n.push('pilote épuisé'); res.push({ ...v, gain: g, note: n.join(', ') }); } }
      if (i < V.length) setTimeout(lot); else { conseils = res.sort((a, b) => b.gain - a.gain).slice(0, 6); dessinerResume(); }
    }; setTimeout(lot, 20);
  }

  app.on('nouvelle', () => { est = null; etape = 0; vu = -1; page = 'plan'; charger(); });
  app.on('course', (m) => { if (!setup || (m.inscription && !modifie)) charger(); if (app.vue === 'preparer') montrer(); });
  // En course, la frise et les heures suivent la voiture ; les cartes ne sont refaites qu'au changement de secteur.
  let premier = true, fini = false; app.on('moi', () => {
    if (app.vue !== 'preparer') return; if (premier || absent() !== fini || secteurActuel() !== vu) { premier = false; return montrer(); } if (!fini && enCourse() && Math.abs(app.T - tEst) > 60 * Math.max(1, app.meta.vitesse)) estimerTout();
  });
  function montrer() {
    if (!setup) return; const k = secteurActuel(); if (enCourse() && k !== vu) { if (vu < 0 || etape === Math.floor(vu / SECTEURS_PAR_ETAPE)) etape = Math.max(0, Math.floor(k / SECTEURS_PAR_ETAPE)); vu = k; }
    if (enCourse()) est = null; fini = absent(); dessiner(); if (fini) return; est ??= calculer(); estimerTout();
  }
  return { montrer };
}
