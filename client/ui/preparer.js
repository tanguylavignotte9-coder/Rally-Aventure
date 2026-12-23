// Préparer (avant) / Stratégie (pendant) : le parcours et le plan de course lus ensemble, puis voiture et simulateur.
import { h, duree, minutes, heure, vers } from '/util.js';
import * as C from '/shared/catalog.js';
import * as M from '/shared/model.js';
import { COURSE, RESERVE, CRANS, PARIS, RISQUES } from '/shared/regles.js';
import { estimer, planConseille } from '/shared/estimate.js';
import { bulletin } from '/shared/weather.js';
import { diagnostic, pistes, trier, comparer, juger, danger, ouSecteurs } from '/shared/conseils.js';
import { profil, tendances, cran, mot } from '/shared/echelles.js';
import { SURFACES, SECTEURS_PAR_ETAPE } from '/shared/route.js';
import { camembert, melangeSurfaces, boutonsAllure } from './graphes.js';
import { frise } from './frise.js';
import { crans, niveau, echelle, tendance, balance } from './jauges.js';
import { iconeMeteo, phrase, auPassage } from './meteo.js';
import { previsions, traits, conseils as avis, difficulte, lieuEtape } from './secteur.js';

const STYLES = { prudent: ['Prudent', 'Finir sans casse, pour découvrir.'], equilibre: ['Équilibré', 'Bon rythme, arrêts réguliers.'], attaque: ['Attaque', 'Viser la victoire, avec des risques.'] };

export function vuePreparer(el, app) {
  let setup, plan, style = 'equilibre', couleur = '#e63946', equipe = '', est = null, minuteur = 0, modifie = false, conseils = null, travail = 0, revue = null, tRevue = 0, toutMeteo = false, page = 'plan', etape = 0, vu = -1, tEst = 0, modele = '';
  const gauche = h('div'), resume = h('aside'), zFrise = h('div.panneau.frise'), zEtape = h('div'), zMeteo = h('section.panneau'), zRevue = h('section.panneau.revue'), action = h('div.action'); el.append(h('div.large.prep', {}, gauche, resume), action);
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
    conseils = revue = null; modifie = false;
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
    modifie = true; conseils = revue = null; travail++;
    if (!enCourse()) localStorage.setItem(cle(), JSON.stringify({ setup, plan, couleur, equipe }));
    if (redessine) dessiner(); clearTimeout(minuteur); minuteur = setTimeout(estimerTout, 180); dessinerResume();
  }

  function estimerTout() { est = calculer(); tEst = app.T || 0; dessinerResume(); dessinerFrise(); dessinerMeteo(); majTemps(); revoir(); }

  // ---- Colonne de gauche ----
  const choix = (x, actif, prix, clic, extra) => h('button.choix', { type: 'button', 'aria-pressed': actif, onclick: clic }, h('div.t', {}, h('span', {}, x.nom), h('span.prix', {}, `${prix} k€`)), h('p', {}, x.desc), extra);
  const AIDE = { Voiture: 'voitures', Équipement: 'equipement', Pneus: 'pneus', 'Plan de course': 'consignes' };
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
      !enCourse() && h('div.segment.pages', { role: 'group', 'aria-label': 'Partie à régler' }, [['plan', 'Parcours et plan'], ['voiture', 'Voiture']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': page === k, onclick: () => { page = k; dessiner(); el.scrollTop = 0; } }, n)))));
    if (garage) {
      bl.push(terrain(), profilVoiture());
      bl.push(bloc(1, 'Voiture', null, h('div.cartes', {}, C.VEHICULES.map((v) => choix(v, setup.vehicule === v.id, v.cout, () => { setup.vehicule = v.id; change(); }, [h('p', {}, v.type), h('div.niveaux', {}, profil(C.fiche({ ...setup, vehicule: v.id })).filter((q) => q.id !== 'nuit' && q.id !== 'agilite').map((q) => niveau(q.nom, q.note, '', { aide: q.aide }))), h('ul', {}, v.plus.map((t) => h('li.plus', {}, t)), v.moins.map((t) => h('li.moins', {}, t)))])))));
      bl.push(bloc(2, 'Équipement', null, C.CLES_OPTIONS.map((k) => { const o = C.OPTIONS[k], a = o.choix.find((c) => c.id === setup[k]); return h('div.ligneopt', {}, h('b', {}, o.nom), h('div.segment', { role: 'group', 'aria-label': o.nom }, o.choix.map((c) => h('button', { type: 'button', 'aria-pressed': c === a, onclick: () => { setup[k] = c.id; change(); } }, `${c.nom}${c.cout ? ` · ${c.cout}` : ''}`))), h('p', {}, a.desc, ' ', tendances(a).map(tendance))); }),
        h('div.ligneopt', {}, h('b', {}, 'Roues de secours'), compteur(setup.secours, 0, RESERVE.secoursMax, (v) => { setup.secours = v; change(); }), h('p', {}, `${RESERVE.secoursCout} k€ et ${RESERVE.secoursKg} kg pièce. Sans roue de secours, une crevaison fait perdre bien plus de temps. Elles sont remplacées à chaque arrêt au bivouac.`))));
      bl.push(bloc(3, 'Pneus', `${RESERVE.trainCout} k€ le train de rechange, à monter aux bivouacs`, h('div.panneau', {}, C.PNEUS.map((p) => h('div.ligneopt', {}, h('b', {}, p.nom), h('div.rang', {}, compteur(setup.stock[p.id], 0, RESERVE.trainsMax, (v) => { setup.stock[p.id] = v; change(); }), h('label.rang', {}, h('input', { type: 'radio', name: 'pd', checked: setup.pneuDepart === p.id, onchange: () => { setup.pneuDepart = p.id; change(); }, style: 'min-height:0;width:18px;height:18px' }), 'monté au départ')), h('p', {}, p.desc))))));
    } else bl.push(bloc(0, 'Plan de course', enCourse() ? null : 'Choisis un style : le plan complet se remplit, puis affine étape par étape.',
      h('div.cartes.styles', {}, Object.entries(STYLES).map(([k, [n, d]]) => h('button.choix', { type: 'button', 'aria-pressed': style === k && JSON.stringify(plan) === modele, onclick: () => { style = k; const r = plan.regles.duel; plan = planConseille(route(), C.fiche(setup), setup, k, { heureDepart: app.heureDepart() }); plan.regles.duel = r; modele = JSON.stringify(plan); change(); } }, h('div.t', {}, n), h('p', {}, d)))),
      zFrise, zMeteo, zEtape), zRevue, regles());
    gauche.replaceChildren(...bl); if (!garage) { dessinerFrise(); dessinerMeteo(); dessinerEtape(); dessinerRevue(); } el.scrollTop = y;
  }
  /** Ce que le parcours demande à la voiture, rappelé au moment de la choisir. */
  function terrain() {
    const S = route().secteurs, surf = SURFACES.map((_, i) => S.reduce((t, q) => t + q.surf[i], 0) / S.length), m = S.map((q) => previsions(app, q)), nb = (f) => S.filter(f).length, sect = (n) => `${n} secteur${n > 1 ? 's' : ''} sur ${S.length}`;
    return h('div.panneau.demande', {}, camembert(surf, { taille: 96 }), h('div', {}, h('h3', {}, 'Ce que le parcours demande'), h('ul', {}, ...[
      [nb((q) => m[q.i].nuit), 'de nuit : l’éclairage compte'], [nb((q) => m[q.i].risquePluie > 0.35), 'avec pluie possible : pense aux pneus Boue'], [nb((q) => m[q.i].risqueVoile > 0.35), 'où la vue peut se boucher : brouillard ou vent de sable'], [nb((q) => q.rough > 0.45), 'cassants : suspension et pneus solides'], [nb((q) => q.surf[0] > 0.35), 'très sableux : puissance et pneus Sable'],
    ].filter(([n]) => n).map(([n, t]) => h('li', {}, h('b', {}, sect(n)), ` ${t}.`)))));
  }
  /** Qualités de la voiture choisie, équipée : elles bougent à chaque réglage. */
  function profilVoiture() { const f = C.fiche(setup); return h('div.panneau.profil', {}, h('h3', {}, `Ta voiture : ${f.v.nom}`), h('div.niveaux', {}, profil(f).map((q) => niveau(q.nom, q.note, '', { ton: q.note > 3 ? 'bon' : 'neutre', aide: q.aide }))), h('p.petit.muet', {}, 'Comparé à la pire et à la meilleure voiture qu’on puisse monter. Les chiffres exacts sont dans le wiki.')); }
  function compteur(v, min, max, f) { return h('span.compteur', {}, h('button', { type: 'button', 'aria-label': 'Moins', disabled: v <= min, onclick: () => f(v - 1) }, '−'), h('b', {}, String(v)), h('button', { type: 'button', 'aria-label': 'Plus', disabled: v >= max, onclick: () => f(v + 1) }, '+')); }
  const segment = (nom, L, v, f) => h('div.segment', { role: 'group', 'aria-label': nom }, L.map(([k, n]) => h('button', { type: 'button', 'aria-pressed': k === v, onclick: () => { f(k); change(); } }, n)));
  function regles() {
    const r = plan.regles, L = (nom, k, aide) => { const v = CRANS[k].map(([x]) => x).reduce((a, x) => (Math.abs(x - r[k]) < Math.abs(a - r[k]) ? x : a)); return h('div.ligneopt', {}, h('b', {}, nom), segment(nom, CRANS[k], v, (x) => (r[k] = x)), h('p', {}, aide)); };
    return h('section.panneau', {}, h('div.rang', {}, h('h3', {}, 'Consignes automatiques'), h('button.discret.aide-wiki.pousse', { type: 'button', onclick: () => app.wiki('consignes') }, 'En savoir plus')), h('p.muet.petit', {}, 'L’équipage les applique aux bivouacs réglés sur « Auto », même quand tu n’es pas là.'),
      L('Changer les pneus', 'pneus', 'Tôt : toujours de bons pneus, mais plus d’arrêts et plus de trains. Tard : l’inverse, avec des crevaisons.'), L('Réparer', 'reparer', 'Réparer tôt prend peu de temps à chaque fois. Attendre fait perdre de la vitesse et risque la casse.'), L('Se reposer', 'repos', 'Un pilote fatigué fait des fautes. Le repos se prend pendant les réparations.'), L('Arrêt d’urgence', 'urgence', 'Quand réparer tout de suite au bord du chemin, bien plus lentement qu’au bivouac.'),
      h('div.ligneopt', {}, h('b', {}, 'Voiture plus rapide derrière'), h('div.segment', {}, [['fairplay', 'Laisser passer vite'], ['defendre', 'Défendre']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': r.duel === k, onclick: () => { r.duel = k; change(); } }, n))), h('p', {}, r.duel === 'fairplay' ? 'Moins de temps et de risques perdus en bagarre.' : 'Le pilote garde sa trajectoire bien plus longtemps, avec plus de risque de contact.')));
  }
  const sel = (v, opts, f, off, nom) => h('select', { disabled: off, 'aria-label': nom, onchange: (e) => { f(e.target.value); change(); } }, opts.map(([k, n]) => h('option', { value: String(k), selected: String(k) === String(v) }, n)));
  /** Le parcours et le plan sur le même axe : c'est la vue d'ensemble et la navigation entre étapes. */
  function dessinerFrise() {
    const L = zFrise.clientWidth - 24; if (!plan || L < 100 || absent()) return; if (!est) est = calculer();
    zFrise.replaceChildren(frise({ route: route(), est, plan, f: C.fiche(setup), meteo: route().secteurs.map((q) => previsions(app, q)), depart: app.heureDepart(), etape, radar: (sm, dh) => { const q = route().secteurs[Math.min(route().secteurs.length - 1, Math.floor(sm / route().secteurs[0].s1))], a = app.passage(q.i), b = q.i + 1 < route().secteurs.length ? app.passage(q.i + 1) : a; return auPassage(app, sm, a + ((sm - q.s0) / (q.s1 - q.s0)) * (b - a), dh, contexte().maintenant); }, ici: enCourse() ? secteurActuel() : -1, pos: enCourse() ? app.moi.s : null, largeur: L, choisir: (i) => allerEtape(Math.floor(i / SECTEURS_PAR_ETAPE), i) }));
  }
  /** Bulletin des passages difficiles, avec ce qu'on peut y faire, et consignes météo. */
  function dessinerMeteo() {
    if (!est || absent()) return; const R = route(), S = R.secteurs, now = contexte().maintenant, k0 = Math.max(0, secteurActuel() + (enCourse() ? 1 : 0)), prev = S.map((q) => previsions(app, q)), B = bulletin(R, (i) => prev[i], now, k0), r = plan.regles;
    const carte = (e) => {
      const l = Array.from({ length: e.i1 - e.i0 + 1 }, (_, k) => e.i0 + k), eau = e.famille === 'eau', terre = l.some((i) => S[i].surf[3] + S[i].surf[4] > 0.3), biv = R.bivouacs.filter((b) => b.secteur <= e.i0 && b.secteur > k0 - (enCourse() ? 0 : 1)).at(-1), vite = l.filter((i) => plan.secteurs[i].al > 0);
      const effet = eau ? (terre ? 'La terre devient de la boue : l’adhérence chute.' : 'Le sol devient plus glissant.') : e.T.id === 'tempete' ? 'On y voit très mal, et le sable encrasse le refroidissement.' : 'On y voit très mal : il faut lever le pied.';
      return h('li', {}, iconeMeteo(e.T, false, 30), h('div', {}, h('b', {}, `${e.T.nom} ${mot('pluie', e.risque)}`), h('span.muet', {}, ` vers ${vers(e.hp)}, ${ouSecteurs(l).toLowerCase()}. Prévision ${mot('confiance', e.confiance)}.`), h('p.petit', {}, effet, e.decale !== null && h('b', {}, ` Y passer ${Math.abs(e.decale) > 1 ? 'deux heures' : 'une heure'} plus ${e.decale > 0 ? 'tard' : 'tôt'} l’éviterait sans doute.`))),
        h('div.rang', {}, h('button.petit', { type: 'button', onclick: () => allerEtape(Math.floor(e.i0 / SECTEURS_PAR_ETAPE), e.i0) }, 'Voir'), vite.length > 0 && h('button.petit', { type: 'button', bulle: 'Un cran d’allure en moins sur ces secteurs', onclick: () => { for (const i of vite) plan.secteurs[i].al--; change(); } }, 'Lever le pied ici'), e.decale > 0 && biv && e.confiance > 0.25 && h('button.petit', { type: 'button', onclick: () => { Object.assign(plan.bivouacs[biv.i], { arret: 'oui', repos: 60 * e.decale }); change(); } }, `Laisser passer à ${biv.nom}`)));
    };
    zMeteo.replaceChildren(...[h('div.rang', {}, h('h3', {}, 'Bulletin météo'), h('button.discret.aide-wiki.pousse', { type: 'button', onclick: () => app.wiki('meteo') }, 'En savoir plus')),
      B.length ? [h('ul.bulletin', {}, (toutMeteo ? B : B.slice(0, 3)).map(carte)), B.length > 3 && h('button.petit', { type: 'button', style: 'margin-bottom:12px', onclick: () => { toutMeteo = !toutMeteo; dessinerMeteo(); } }, toutMeteo ? 'Réduire' : `Voir la suite (${B.length - 3})`)] : h('p.muet', {}, 'Aucun mauvais temps annoncé sur ta route. Les prévisions lointaines peuvent encore changer.'),
      h('div.ligneopt', {}, h('b', {}, 'Par mauvais temps'), segment('Par mauvais temps', [[0, 'Garder l’allure'], [1, 'Un cran de moins'], [2, 'Deux crans de moins']], r.meteo, (v) => (r.meteo = v)), h('p', {}, 'Appliqué tout seul dès que le sol est détrempé ou que la vue se bouche, même si la prévision s’est trompée.')),
      h('div.ligneopt', {}, h('b', {}, 'Choix des pneus'), segment('Choix des pneus', Object.entries(PARIS), r.pari, (v) => (r.pari = v)), h('p', {}, r.pari === 'sec' ? 'L’équipage ignore la pluie annoncée : payant si elle ne vient pas.' : r.pari === 'pluie' ? 'L’équipage monte toujours de quoi affronter la boue, s’il y en a en stock.' : 'À chaque arrêt, l’équipage choisit les pneus en stock d’après la prévision du moment.'))].flat().filter(Boolean));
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
      traits(route(), q), h('p.petit.ciel', { bulle: `Prévision ${mot('confiance', m.confiance)}` }, iconeMeteo(m.T, m.nuit, 18), ` ${phrase(m)}, ${mot('temperature', m.temp)}${m.nuit ? ', de nuit' : ''}`), h('ul.petit', {}, avis(q, m).map((c) => h('li', {}, c))),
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
    for (const x of zEtape.querySelectorAll('[data-q]')) { const q = est.secteurs.find((y) => y.i === +x.dataset.q); if (q) x.replaceChildren(h('b', {}, `Vers ${vers(app.passage(q.i))}`), `, rythme ${mot('rythme', q.vmoy / moyenne() - 1)}${q.al < plan.secteurs[q.i].al ? ' (allure baissée par la consigne météo)' : ''}, `, h(`span.risque.r${q.risque}`, {}, `risque ${RISQUES[q.risque].nom}`)); }
    for (const x of zEtape.querySelectorAll('[data-b]')) { const b = route().bivouacs[+x.dataset.b]; if (enCourse() && b.secteur <= secteurActuel()) continue; const a = est.arrets.find((q) => q.b === b.i); x.textContent = a ? `Vers ${vers(hd + a.t / 3600)}, arrêt d’environ ${minutes(Math.max(60, Math.round(a.duree / 300) * 300 || 60))} : ${detailArret(a)}` : 'Pas d’arrêt prévu'; }
  }
  const moyenne = () => { const S = est.secteurs; return S.reduce((t, q) => t + q.vmoy, 0) / S.length; };
  const detailArret = (a) => [a.op.litres > 0 && 'essence', a.op.pneu >= 0 && `pneus ${C.PNEUS[a.op.pneu].nom.toLowerCase()}`, a.detail.reparation > 0 && (a.detail.reparation > 1500 ? 'grosses réparations' : a.detail.reparation > 600 ? 'réparations' : 'petites réparations'), a.op.repos > 0 && `repos ${a.op.repos} min`].filter(Boolean).join(', ') || 'contrôle rapide';

  // ---- Colonne de droite ----
  function dessinerResume() {
    if (!setup) return; const cout = C.coutSetup(setup), reste = C.BUDGET - cout, inscrit = !!app.meta.inscription, out = [];
    if (!enCourse()) out.push(h('div.panneau', {}, h('div.rang', {}, h('h3', {}, 'Budget'), h('b.pousse', { style: reste < 0 ? 'color:var(--grave)' : '' }, reste < 0 ? `Dépassé de ${-reste} k€` : `Reste ${reste} k€`)), h('div.barre', { style: 'margin-top:8px' }, h('i', { style: `width:${Math.min(100, (100 * cout) / C.BUDGET)}%;${reste < 0 ? 'background:var(--grave)' : ''}` }))));
    if (est) {
      const hd = app.heureDepart(), T0 = enCourse() ? app.moi.tDepart : 0, arr = hd + est.total / 3600, bas = est.min - T0, haut = est.max - T0, g = revue?.filter((x) => x.verdict === 'gaffe').length ?? 0, n = revue?.length ?? 0;
      out.push(h('div.panneau', {}, h('span.muet', {}, enCourse() ? 'Temps total probable' : 'Temps de course probable'), h('div.gros', {}, `${rond(bas)} à ${rond(haut)}`), h('div.fourchette', { 'aria-hidden': 'true' }, h('i', { style: `left:${(100 * (est.course - bas)) / (haut - bas)}%` })), h('p.petit.muet', {}, `Le plus probable : ${rond(est.course)}, arrivée vers ${vers(arr)}${arr >= 48 ? ' le surlendemain' : arr >= 24 ? ' le lendemain' : ''}. Rien n’est joué : fautes, crevaisons et météo peuvent faire bien mieux ou bien pire.`),
        h('div.niveaux', {}, echelle('global', danger(est)), echelle('sorties', est.sorties), echelle('crevaisons', est.crevaisons), niveau('Arrêts prévus', Math.min(5, est.arrets.length), String(est.arrets.length), { aide: `Environ ${duree(est.tempsArret)} à l’arrêt en tout` })),
        h('p', { style: 'margin:12px 0 0' }, !revue ? h('span.muet', {}, 'Relecture du plan…') : h('button', { type: 'button', style: 'width:100%', onclick: () => { page = 'plan'; dessiner(); zRevue.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, g ? `${g} gaffe${g > 1 ? 's' : ''} dans ton plan : voir` : n ? 'Pas de gaffe, quelques idées : voir' : 'Plan solide : chercher mieux'))));
    } else out.push(h('div.panneau.muet', {}, 'Calcul de la stratégie…'));
    if (enCourse()) out.push(envoi(reste, inscrit));
    else {
      const nom = h('input', { value: equipe, maxlength: '24', placeholder: app.meta.moi || 'Nom d’équipe', 'aria-label': 'Nom d’équipe', style: 'flex:1;min-width:0', oninput: (e) => { equipe = e.target.value; } });
      out.push(h('div.panneau', {}, h('div.rang', {}, nom, h('input', { type: 'color', value: couleur, 'aria-label': 'Couleur de la voiture', onchange: (e) => { couleur = e.target.value; } })),
        h('div.rang', { style: 'margin-top:12px' }, envoi(reste, inscrit), inscrit && h('button.discret', { onclick: () => app.envoyer({ t: 'desinscrire' }) }, 'Se retirer')),
        inscrit && h('p.petit', {}, modifie ? '▲ Changements non enregistrés.' : '✔ Inscription enregistrée. Modifiable jusqu’au départ.')));
      if (app.meta.inscrits.length) out.push(h('div.panneau', {}, h('h3', {}, 'Au départ'), app.meta.inscrits.map((i) => h('div.rang', { style: 'margin-top:6px' }, h('i', { style: `width:12px;height:12px;border-radius:3px;background:${i.couleur}` }), i.equipe, i.equipe !== i.joueur && h('span.muet', {}, i.joueur))), h('p.petit.muet', {}, `${COURSE.bots} équipes gérées par l’ordinateur complètent la grille.`)));
    }
    resume.replaceChildren(...out); action.replaceChildren(h('span', {}, h('b', {}, est ? `${rond(est.min - (enCourse() ? app.moi.tDepart : 0))} à ${rond(est.max - (enCourse() ? app.moi.tDepart : 0))}` : '…'), h('span.muet.petit', {}, enCourse() ? 'temps probable' : reste < 0 ? `dépassé de ${-reste} k€` : `reste ${reste} k€`)), envoi(reste, inscrit));
  }
  /** Bouton principal, dans la colonne et dans la barre du bas sur téléphone. */
  const envoi = (reste, inscrit) => (enCourse() ? h('button.fort', { disabled: !modifie, onclick: () => { app.envoyer({ t: 'plan', plan }); modifie = false; dessinerResume(); } }, modifie ? 'Transmettre le plan' : 'Plan transmis')
    : h('button.fort', { style: 'flex:1', disabled: reste < 0, onclick: inscrire }, reste < 0 ? 'Budget dépassé' : inscrit ? (modifie ? 'Enregistrer' : 'Mettre à jour l’inscription') : 'S’inscrire à la course'));
  function inscrire() { app.envoyer({ t: 'inscrire', setup, plan, couleur, equipe: equipe || app.meta.moi }); modifie = false; }

  /** Durée arrondie au quart d'heure : l'estimation n'est pas plus précise que cela. */
  const rond = (x) => { const m = Math.round(x / 900) * 15; return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };

  // ---- Relecture du plan : les points faibles, puis d'autres stratégies à essayer ----
  const premierLibre = () => (enCourse() ? Math.max(0, secteurActuel()) : 0);
  /** Travail découpé en petits morceaux, abandonné dès que le plan change. */
  const parLots = (L, f, fin) => { const id = travail; let i = 0; const lot = () => { if (id !== travail) return; const t0 = performance.now(); while (i < L.length && performance.now() - t0 < 30) f(L[i++]); if (i < L.length) setTimeout(lot, 4); else fin(); }; setTimeout(lot, 20); };
  const appliquer = (x) => { setup = x.s; plan = x.p; change(); };
  function revoir() {
    clearTimeout(tRevue); if (revue || !est || absent()) return; const id = travail;
    tRevue = setTimeout(() => {
      if (id !== travail || !est) return; const base = est, meteo = route().secteurs.map((q) => previsions(app, q)), L = diagnostic({ route: route(), f: C.fiche(setup), setup, plan, est: base, meteo, k0: premierLibre(), enCourse: enCourse() });
      parLots(L, (d) => { d.effet = d.fix ? comparer(base, calculer(d.fix.s, d.fix.p)) : null; d.verdict = juger(d, d.effet); if (!d.verdict && d.gravite === 3) { d.verdict = 'mieux'; d.fix = null; d.pourquoi += ' Aucune correction simple ne suffit : règle d’abord les autres points.'; } }, () => { const O = ['gaffe', 'mieux', 'prudence']; revue = L.filter((d) => d.verdict).sort((a, b) => O.indexOf(a.verdict) - O.indexOf(b.verdict) || (b.effet?.gain ?? -1e9) - (a.effet?.gain ?? -1e9)); dessinerRevue(); dessinerResume(); });
    }, 350);
  }
  const VERDICTS = { gaffe: 'Gaffe', mieux: 'À améliorer', prudence: 'Choix à peser' };
  const FAMILLES = { deux: ['Meilleur sans risque', 'Du temps gagné, sans danger en plus.'], audace: ['Plus audacieux', 'Plus rapide en moyenne, mais plus exposé aux fautes et à la casse.'], prudence: ['Plus sûr', 'Un peu de temps cédé contre moins de mauvaises surprises.'] };
  function dessinerRevue() {
    const out = [h('div.rang', {}, h('h2', {}, 'Trouver des améliorations')), h('h3', {}, 'Ce qui cloche dans ton plan')];
    if (!revue) out.push(h('p.muet', {}, 'Relecture du plan…'));
    else if (!revue.length) out.push(h('ul.alertes', {}, h('li.n0', {}, 'Rien à reprocher à ce plan. Il reste des paris à tenter ci-dessous.')));
    else out.push(h('div.points', {}, revue.map((d) => h(`article.point.${d.verdict}`, {}, h('div', {}, h('b.verdict', {}, VERDICTS[d.verdict]), h('h4', {}, d.titre), h('p.petit', {}, d.pourquoi, d.secteurs.length > 0 && h('span.muet', {}, ` ${ouSecteurs(d.secteurs)}.`.replace('….', '…')))),
      d.fix && h('div.remede', {}, h('span', {}, h('b', {}, 'Solution : '), d.fix.nom), balance(d.effet)), h('div.rang', {}, d.fix && h('button', { type: 'button', onclick: () => appliquer(d.fix) }, 'Corriger'), d.secteurs.length > 0 && h('button.discret', { type: 'button', onclick: () => { allerEtape(Math.floor(d.secteurs[0] / SECTEURS_PAR_ETAPE), d.secteurs[0]); zEtape.scrollIntoView({ behavior: 'smooth' }); } }, 'Voir l’endroit'))))));
    out.push(h('h3', {}, 'Jouer autrement'));
    if (!conseils) out.push(h('p.muet.petit', {}, 'Compare des dizaines de stratégies à la tienne : ce qu’elles rapportent, et ce qu’elles font risquer.'), h('button', { type: 'button', onclick: chercher }, 'Chercher des alternatives'));
    else if (conseils === 'encours') out.push(h('p.muet', { 'aria-live': 'polite' }, 'Essais en cours…'));
    else {
      const F = Object.entries(conseils).filter(([, l]) => l.length); if (!F.length) out.push(h('p.muet', {}, 'Aucune autre stratégie simple ne vaut mieux que la tienne.'));
      out.push(h('div.familles', {}, F.map(([k, l]) => h('section', {}, h('h4', {}, FAMILLES[k][0]), h('p.petit.muet', {}, FAMILLES[k][1]), l.map((x) => { const d = C.coutSetup(x.s) - C.coutSetup(setup); return h('div.conseil', {}, h('span', {}, x.nom, d !== 0 && h('span.muet', {}, ` (${d > 0 ? `coûte ${d} k€` : `rend ${-d} k€`})`)), balance(x), h('button', { type: 'button', onclick: () => appliquer(x) }, 'Essayer')); })))));
    }
    out.push(h('p.petit.muet', {}, 'Ces avis viennent du simulateur et de la prévision météo : ils donnent une tendance, pas une promesse.')); zRevue.replaceChildren(...out);
  }
  function chercher() {
    if (!est) return; const base = est, V = pistes({ route: route(), setup, plan, meteo: route().secteurs.map((q) => previsions(app, q)), k0: premierLibre(), enCourse: enCourse() }), res = []; conseils = 'encours'; dessinerRevue();
    parLots(V, (v) => res.push({ ...v, ...comparer(base, calculer(v.s, v.p)) }), () => { conseils = trier(res); dessinerRevue(); });
  }

  app.on('nouvelle', () => { est = null; travail++; etape = 0; vu = -1; page = 'plan'; charger(); });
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
