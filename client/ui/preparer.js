// Préparer (avant) / Stratégie (pendant) : le parcours et le plan de course lus ensemble, puis voiture et simulateur.
import { h, duree, minutes, heure, vers } from '/util.js';
import * as C from '/shared/catalog.js';
import * as M from '/shared/model.js';
import { vueBilan } from '/ui/bilan.js';
import { COURSE, RESERVE, CRANS, PARIS, RISQUES, CONSIGNES, SITUATIONS, RIVAL, DEPARTS } from '/shared/regles.js';
import { estimer } from '/shared/estimate.js';
import { bulletin } from '/shared/weather.js';
import { cartesDilemmes, cleDilemmes } from './dilemmes.js';
import { lecture, comparer, danger, ouSecteurs } from '/shared/conseils.js';
import { profil, tendances, cran, mot } from '/shared/echelles.js';
import { SURFACES, SECTEURS_PAR_ETAPE } from '/shared/route.js';
import { camembert, melangeSurfaces, boutonsAllure } from './graphes.js';
import { moments, listeAgenda } from './agenda.js';
import { frise } from './frise.js';
import { crans, niveau, echelle, tendance, balance } from './jauges.js';
import { iconeMeteo, phrase, auPassage } from './meteo.js';
import { previsions, traits, conseils as avis, difficulte, lieuEtape } from './secteur.js';

/** Points de départ : une allure et des consignes, les mêmes partout. Adapter le plan au parcours est le travail du joueur. */
const STYLES = {
  prudent: ['Prudent', 'Allure modérée, arrêts fréquents. Souple face aux imprévus, mais lent si tout va bien.', 1, { pneus: 50, reparer: 30, repos: 45, meteo: 1 }],
  equilibre: ['Équilibré', 'Un rythme moyen partout. Rien de fort, rien de faible.', 2, {}],
  attaque: ['Attaque', 'Vite partout, arrêts tardifs. Peut creuser l’écart, ou tout perdre sur une faute.', 3, { pneus: 75, repos: 75, pari: 'sec', avarie: 'risquer', poussiere: 'attaquer' }],
};

export function vuePreparer(el, app) {
  let setup, plan, style = 'equilibre', couleur = '#e63946', equipe = '', est = null, minuteur = 0, modifie = false, repere = null, travail = 0, revue = null, tRevue = 0, page = 'voiture', etape = 0, vu = -1, tEst = 0, modele = '';
  const gauche = h('div'), resume = h('aside'), zFrise = h('div.panneau.frise'), zEtape = h('div'), zMeteo = h('div.plis'), zRevue = h('section.panneau.revue'), zCompare = h('div'), zAgenda = h('div.plis'), zDilemmes = h('div.dilemmes'), action = h('div.action'); el.append(h('div.large.prep', {}, gauche, resume), action);
  new ResizeObserver(() => dessinerFrise()).observe(zFrise);
  /** Bloc à ouvrir : le titre dit le sujet, le résumé dit où on en est. Il reste ouvert quand la page se redessine. */
  const legende = { ouverte: false }, ouverts = new Set(); function pli(id, titre, resume, ...c) { return h('details.pli', { open: ouverts.has(id), ontoggle: (e) => { if (e.target.open) ouverts.add(id); else ouverts.delete(id); } }, h('summary', {}, h('b', {}, titre), resume && h('span.muet.petit', {}, resume)), ...c); }
  const enCourse = () => app.meta.phase !== 'inscription', route = () => app.route, cle = () => `prep-${app.meta.seed}`;
  /** Plus rien à régler : pas inscrit à la course en cours, ou déjà arrivé. */
  const absent = () => enCourse() && (!app.moi || app.moi.etat === 'fini');
  const secteurActuel = () => (app.moi ? Math.min(route().secteurs.length - 1, Math.floor(app.moi.s / route().secteurs[0].s1)) : -1);

  function charger() {
    const i = app.meta.inscription; let b = null; try { b = JSON.parse(localStorage.getItem(cle())); } catch { /* brouillon illisible */ }
    const src = i ?? b; modele = '';
    setup = C.nettoyerSetup(src?.setup ?? C.SETUP_DEFAUT); couleur = src?.couleur ?? couleur; equipe = src?.equipe ?? '';
    plan = src?.plan ? M.nettoyerPlan(route(), app.meta.plan ?? src.plan) : depart(style);
    if (!src?.plan) modele = JSON.stringify(plan);
    repere = revue = null; modifie = false;
  }
  function depart(k) { const p = M.planDefaut(route(), STYLES[k][2]); Object.assign(p.regles, STYLES[k][3]); return p; }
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
  /** Estimation du plan actuel, ou null s'il n'y a rien à prévoir. */
  app.estimation = () => (!setup || absent() ? null : (est ??= calculer()));
  const calculer = (s = setup, p = plan) => { const r = estimer(route(), C.fiche(s), s, p, contexte()); if (enCourse() && app.moi) r.course = r.total - app.moi.tDepart; else r.course = r.total; return r; };
  function change(redessine = true) {
    modifie = true; revue = null; travail++;
    if (!enCourse()) localStorage.setItem(cle(), JSON.stringify({ setup, plan, couleur, equipe }));
    if (redessine) dessiner(); clearTimeout(minuteur); minuteur = setTimeout(estimerTout, 180); dessinerResume();
  }

  function estimerTout() { est = calculer(); tEst = app.T || 0; dessinerResume(); dessinerFrise(); dessinerMeteo(); dessinerAgenda(); majTemps(); revoir(); }

  // ---- Colonne de gauche ----
  const choix = (x, actif, prix, clic, extra) => h('button.choix', { type: 'button', 'aria-pressed': actif, onclick: clic }, h('div.t', {}, h('span', {}, x.nom), h('span.prix', {}, `${prix} k€`)), h('p', {}, x.desc), extra);
  const AIDE = { Voiture: 'voitures', Équipement: 'equipement', Pneus: 'pneus', 'Plan de course': 'consignes' };
  const bloc = (n, t, note, ...c) => h('section.etape', {}, h('header', {}, h('h2', {}, n ? `${n}. ${t}` : t), note && h('span.muet', {}, note), h('button.discret.aide-wiki.pousse', { type: 'button', onclick: () => app.wiki(AIDE[t]), 'aria-label': `${t} : ouvrir le wiki` }, 'En savoir plus')), ...c);

  const tourner = (k) => { page = k; dessiner(); el.scrollTop = 0; };
  function dessiner() {
    if (!app.route || !setup) return; const y = el.scrollTop, bl = [], R = route();
    if (absent()) {
      const [titre, texte] = app.moi ? ['Tu es arrivé !', `Temps de course : ${duree(app.moi.passages.at(-1))}. Il n’y a plus rien à régler.`] : ['La course est partie', 'Tu n’es pas inscrit à celle-ci. Suis-la en direct ou étudie le parcours : les inscriptions rouvriront pour la prochaine.'];
      if (app.moi && app.bilan) { gauche.replaceChildren(vueBilan(app)); resume.hidden = action.hidden = true; el.scrollTop = y; return; }
      gauche.replaceChildren(h('h2', {}, titre), h('p.muet', {}, texte), h('div.rang', {}, h('button.fort', { onclick: () => app.aller('direct') }, 'Voir le direct'), h('button', { onclick: () => app.aller('parcours') }, 'Voir le parcours'))); resume.hidden = action.hidden = true; return;
    }
    resume.hidden = action.hidden = false;
    const garage = !enCourse() && page === 'voiture';
    bl.push(h('header.entete', {}, h('div', {}, h('h1', {}, `${R.depart} → ${R.arrivee}`), h('p.muet', {}, `${Math.round(R.total / 1000)} km, ${R.bivouacs.length + 1} étapes, départ à ${heure(app.heureDepart())}. ${enCourse() ? 'Modifie ce qui reste à parcourir, puis transmets.' : `${R.caractere.nom}. ${R.caractere.dit} Le plan de base roule, sans plus : à toi de l’adapter à ce parcours.`}`)),
      !enCourse() && h('div.segment.pages', { role: 'group', 'aria-label': 'Partie à régler' }, [['voiture', '1. Voiture'], ['plan', '2. Plan de course']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': page === k, onclick: () => tourner(k) }, n)))));
    if (garage) {
      bl.push(terrain(), profilVoiture());
      bl.push(bloc(1, 'Voiture', null, h('div.cartes', {}, C.VEHICULES.map((v) => choix(v, setup.vehicule === v.id, v.cout, () => { setup.vehicule = v.id; change(); }, h('div.detail', {}, h('p', {}, `${v.type}. ${v.boite.nom}.`), h('div.niveaux', {}, profil(C.fiche({ ...setup, vehicule: v.id })).filter((q) => q.id !== 'nuit' && q.id !== 'agilite').map((q) => niveau(q.nom, q.note, '', { aide: q.aide }))), h('ul', {}, v.plus.map((t) => h('li.plus', {}, t)), v.moins.map((t) => h('li.moins', {}, t))))))), h('p.petit.muet.telephone', {}, 'Touche une voiture pour voir ses qualités et ses défauts.')));
      bl.push(bloc(2, 'Équipement', null, C.CLES_OPTIONS.map((k) => { const o = C.OPTIONS[k], a = o.choix.find((c) => c.id === setup[k]); return h('div.ligneopt', {}, h('b', {}, o.nom), h('div.segment', { role: 'group', 'aria-label': o.nom }, o.choix.map((c) => h('button', { type: 'button', 'aria-pressed': c === a, onclick: () => { setup[k] = c.id; change(); } }, `${c.nom}${c.cout ? ` · ${c.cout}` : ''}`))), h('p', {}, a.desc, ' ', tendances(a).map(tendance))); }),
        h('div.ligneopt', {}, h('b', {}, 'Roues de secours'), compteur(setup.secours, 0, RESERVE.secoursMax, (v) => { setup.secours = v; change(); }), h('p', {}, `${RESERVE.secoursCout} k€ et ${RESERVE.secoursKg} kg pièce. Sans roue de secours, une crevaison fait perdre bien plus de temps. Elles sont remplacées à chaque arrêt au bivouac.`))));
      bl.push(bloc(3, 'Pneus', `${RESERVE.trainCout} k€ le train de rechange, à monter aux bivouacs`, h('div.panneau', {}, C.PNEUS.map((p) => h('div.ligneopt', {}, h('b', {}, p.nom), h('div.rang', {}, compteur(setup.stock[p.id], 0, RESERVE.trainsMax, (v) => { setup.stock[p.id] = v; change(); }), h('label.rang', {}, h('input', { type: 'radio', name: 'pd', checked: setup.pneuDepart === p.id, onchange: () => { setup.pneuDepart = p.id; change(); }, style: 'min-height:0;width:18px;height:18px' }), 'monté au départ')), h('p', {}, p.desc))))), h('p', {}, h('button.fort', { type: 'button', onclick: () => tourner('plan') }, 'Continuer : le plan de course')));
    } else {
      const styles = h('div.cartes.styles', {}, Object.entries(STYLES).map(([k, [n, d]]) => h('button.choix', { type: 'button', 'aria-pressed': style === k && JSON.stringify(plan) === modele, onclick: () => { style = k; plan = depart(k); modele = JSON.stringify(plan); change(); } }, h('div.t', {}, n), h('p', {}, d))));
      bl.push(bloc(0, 'Plan de course', enCourse() ? null : 'Un style donne un point de départ, identique partout. Affine ensuite étape par étape.', !enCourse() && styles, zAgenda, zFrise, zRevue, zEtape, zMeteo, zCompare, regles(), enCourse() && pli('styles', 'Repartir d’un style', 'Remplace tout le plan qui reste', styles)));
    }
    if (enCourse()) bl.splice(1, 0, zDilemmes);
    gauche.replaceChildren(...bl); if (!garage) { dessinerFrise(); dessinerMeteo(); dessinerAgenda(); dessinerEtape(); dessinerRevue(); dessinerDilemmes(true); } el.scrollTop = y;
  }
  let cleD = ''; function dessinerDilemmes(force) { const c = cleDilemmes(app); if (!force && c === cleD) return; cleD = c; zDilemmes.replaceChildren(...cartesDilemmes(app)); }
  /** Ce que le parcours demande à la voiture, rappelé au moment de la choisir. */
  function terrain() {
    const S = route().secteurs, surf = SURFACES.map((_, i) => S.reduce((t, q) => t + q.surf[i], 0) / S.length), m = S.map((q) => previsions(app, q)), nb = (f) => S.filter(f).length, sect = (n) => `${n} secteur${n > 1 ? 's' : ''} sur ${S.length}`;
    return h('div.panneau.demande', {}, camembert(surf, { taille: 96 }), h('div', {}, h('h3', {}, 'Ce que le parcours demande'), h('ul', {}, ...[
      [nb((q) => m[q.i].nuit), 'de nuit : la vitesse dépend de ce que le pilote voit'], [nb((q) => m[q.i].risquePluie > 0.35), 'avec pluie possible : la terre peut devenir de la boue'], [nb((q) => m[q.i].risqueVoile > 0.35), 'où la vue peut se boucher : brouillard ou vent de sable'], [nb((q) => q.rough > 0.45), 'cassants : la suspension fixe la vitesse, et la mécanique souffre'], [nb((q) => q.surf[0] > 0.35), 'très sableux : la voiture s’enfonce et le moteur force'],
    ].filter(([n]) => n).map(([n, t]) => h('li', {}, h('b', {}, sect(n)), ` ${t}.`)))));
  }
  /** Qualités de la voiture choisie, équipée : elles bougent à chaque réglage. */
  function profilVoiture() { const f = C.fiche(setup); return h('div.panneau.profil', {}, h('h3', {}, `Ta voiture : ${f.v.nom}`), h('div.niveaux', {}, profil(f).map((q) => niveau(q.nom, q.note, '', { ton: q.note > 3 ? 'bon' : 'neutre', aide: q.aide }))), h('p.petit.muet', {}, 'Comparé à la pire et à la meilleure voiture qu’on puisse monter. Les chiffres exacts sont dans le wiki.')); }
  function compteur(v, min, max, f) { return h('span.compteur', {}, h('button', { type: 'button', 'aria-label': 'Moins', disabled: v <= min, onclick: () => f(v - 1) }, '−'), h('b', {}, String(v)), h('button', { type: 'button', 'aria-label': 'Plus', disabled: v >= max, onclick: () => f(v + 1) }, '+')); }
  const segment = (nom, L, v, f) => h('div.segment', { role: 'group', 'aria-label': nom }, L.map(([k, n]) => h('button', { type: 'button', 'aria-pressed': k === v, onclick: () => { f(k); change(); } }, n)));
  function regles() {
    const r = plan.regles, L = (nom, k, aide) => { const v = CRANS[k].map(([x]) => x).reduce((a, x) => (Math.abs(x - r[k]) < Math.abs(a - r[k]) ? x : a)); return h('div.ligneopt', {}, h('b', {}, nom), segment(nom, CRANS[k], v, (x) => (r[k] = x)), h('p', {}, aide)); };
    const dit = (T, k) => (T.find(([x]) => x === k)?.[1] ?? '').toLowerCase(), pres = (k) => CRANS[k].reduce((a, x) => (Math.abs(x[0] - r[k]) < Math.abs(a[0] - r[k]) ? x : a))[1].toLowerCase(), DUEL = [['fairplay', 'Laisser passer vite'], ['defendre', 'Défendre']];
    return h('div.plis', {}, h('h3', {}, 'Consignes'), h('p.muet.petit', {}, 'L’équipage les applique tout seul, même quand tu n’es pas là. Ouvre une ligne pour la changer. ', h('button.discret.petit', { type: 'button', onclick: () => app.wiki('consignes') }, 'En savoir plus')),
      !enCourse() && pli('depart', 'Place au départ', DEPARTS[plan.depart], h('div.ligneopt', {}, h('b', {}, 'Partir'), segment('Partir', Object.entries(DEPARTS), plan.depart, (x) => (plan.depart = x)), h('p', {}, 'Le classement se fait au temps, la place ne donne donc aucune avance. Devant : pas de poussière et un chemin encore entier, mais pas de traces à suivre et du gravier à balayer. Derrière : l’inverse, avec des ornières profondes si le sol est meuble et mouillé.'))),
      pli('arrets', 'Arrêts et entretien', `Pneus : ${pres('pneus')}. Réparer : ${pres('reparer')}. Repos : ${pres('repos')}. Urgence : ${pres('urgence')}.`, h('p.muet.petit', {}, 'Pour les bivouacs réglés sur « Auto ».'),
        L('Changer les pneus', 'pneus', 'Tôt : toujours de bons pneus, mais plus d’arrêts et plus de trains. Tard : l’inverse, avec des crevaisons.'), L('Réparer', 'reparer', 'Réparer tôt prend peu de temps à chaque fois. Attendre fait perdre de la vitesse et risque la casse.'), L('Se reposer', 'repos', 'Un pilote fatigué fait des fautes. Le repos se prend pendant les réparations.'), L('Arrêt d’urgence', 'urgence', 'Quand réparer tout de suite au bord du chemin, bien plus lentement qu’au bivouac.')),
      pli('duel', 'Voiture plus rapide derrière', dit(DUEL, r.duel), h('div.ligneopt', {}, h('b', {}, 'Le pilote doit'), segment('Voiture plus rapide derrière', DUEL, r.duel, (x) => (r.duel = x)), h('p', {}, r.duel === 'fairplay' ? 'Moins de temps et de risques perdus en bagarre.' : 'Le pilote garde sa trajectoire bien plus longtemps, avec plus de risque de contact.'))),
      pli('absent', 'Quand tu ne réponds pas', Object.entries(SITUATIONS).map(([k, [nom]]) => `${nom} : ${CONSIGNES[k][r[k]].toLowerCase()}.`).join(' '), h('p.muet.petit', {}, 'En course, l’équipage te demande parfois de trancher. Si tu n’es pas là, voici ce qu’il fait.'),
        ...Object.entries(SITUATIONS).map(([k, [nom, aide]]) => h('div.ligneopt', {}, h('b', {}, nom), segment(nom, Object.entries(CONSIGNES[k]), r[k], (x) => (r[k] = x)), h('p', {}, aide)))),
      h('p', {}, h('button', { type: 'button', onclick: () => app.reglerAlertes() }, 'Être prévenu sur cet appareil')));
  }
  const sel = (v, opts, f, off, nom) => h('select', { disabled: off, 'aria-label': nom, onchange: (e) => { f(e.target.value); change(); } }, opts.map(([k, n]) => h('option', { value: String(k), selected: String(k) === String(v) }, n)));
  /** Le parcours et le plan sur le même axe : c'est la vue d'ensemble et la navigation entre étapes. */
  function dessinerFrise() {
    const L = zFrise.clientWidth - 24; if (!plan || L < 100 || absent()) return; if (!est) est = calculer();
    zFrise.replaceChildren(frise({ route: route(), est, plan, f: C.fiche(setup), meteo: route().secteurs.map((q) => previsions(app, q)), depart: app.heureDepart(), etape, radar: (sm, dh) => { const q = route().secteurs[Math.min(route().secteurs.length - 1, Math.floor(sm / route().secteurs[0].s1))], a = app.passage(q.i), b = q.i + 1 < route().secteurs.length ? app.passage(q.i + 1) : a; return auPassage(app, sm, a + ((sm - q.s0) / (q.s1 - q.s0)) * (b - a), dh, contexte().maintenant); }, ici: enCourse() ? secteurActuel() : -1, pos: enCourse() ? app.moi.s : null, largeur: L, legende, choisir: (i) => allerEtape(Math.floor(i / SECTEURS_PAR_ETAPE), i) }));
  }
  /** Quand revenir : les moments à venir, à l'heure du joueur. En course les prochains sont toujours visibles. */
  function dessinerAgenda() {
    if (!est || absent() || app.vue !== 'preparer') return; const L = moments(app), n = enCourse() ? 4 : 0;
    zAgenda.replaceChildren(...[n > 0 && h('section.panneau', {}, h('h3', {}, 'Les prochains rendez-vous'), listeAgenda(app, L.slice(0, n))), L.length > n && pli('agenda', n ? 'La suite jusqu’à l’arrivée' : 'Agenda de la course', n ? `${L.length - n} autres moments` : 'Bivouacs, nuit et mauvais temps, à l’heure de ta montre', listeAgenda(app, L.slice(n)))].filter(Boolean));
  }
  /** Bulletin des passages difficiles et consignes météo. */
  function dessinerMeteo() {
    if (!est || absent()) return; const R = route(), S = R.secteurs, k0 = Math.max(0, secteurActuel() + (enCourse() ? 1 : 0)), prev = S.map((q) => previsions(app, q)), B = bulletin(R, (i) => prev[i], k0), r = plan.regles;
    const carte = (e) => {
      const l = Array.from({ length: e.i1 - e.i0 + 1 }, (_, k) => e.i0 + k), eau = e.famille === 'eau', terre = l.some((i) => S[i].surf[3] + S[i].surf[4] > 0.3);
      const effet = eau ? (terre ? 'La terre devient de la boue : l’adhérence chute.' : 'Le sol devient plus glissant.') : e.T.id === 'tempete' ? 'On y voit très mal, et le sable encrasse le refroidissement.' : 'On y voit très mal : les fautes se multiplient.';
      return h('li', {}, iconeMeteo(e.T, false, 30), h('div', {}, h('b', {}, `${e.T.nom} ${mot('pluie', e.risque)}`), h('span.muet', {}, ` vers ${vers(e.hp)}, ${ouSecteurs(l).toLowerCase()}. Prévision ${mot('confiance', e.confiance)}.`), h('p.petit', {}, effet)),
        h('div.rang', {}, h('button.petit', { type: 'button', onclick: () => allerEtape(Math.floor(e.i0 / SECTEURS_PAR_ETAPE), e.i0) }, 'Voir')));
    };
    const METEO = [[0, 'Garder l’allure'], [1, 'Un cran de moins'], [2, 'Deux crans de moins']];
    zMeteo.replaceChildren(pli('meteo', 'Bulletin météo', B.length ? `${B.length} passage${B.length > 1 ? 's' : ''} difficile${B.length > 1 ? 's' : ''}, le premier vers ${vers(B[0].hp)} : ${B[0].T.nom.toLowerCase()} ${mot('pluie', B[0].risque)}.` : 'Aucun mauvais temps annoncé.',
      B.length ? h('ul.bulletin', {}, B.map(carte)) : h('p.muet', {}, 'Aucun mauvais temps annoncé sur ta route. Les prévisions lointaines peuvent encore changer.'), h('button.discret.petit', { type: 'button', onclick: () => app.wiki('meteo') }, 'En savoir plus')),
      pli('consmeteo', 'Consignes météo', `Par mauvais temps : ${METEO[r.meteo][1].toLowerCase()}. Pneus : ${PARIS[r.pari].toLowerCase()}.`, h('div.ligneopt', {}, h('b', {}, 'Par mauvais temps'), segment('Par mauvais temps', METEO, r.meteo, (v) => (r.meteo = v)), h('p', {}, 'Appliqué tout seul dès que le sol est détrempé ou que la vue se bouche, même si la prévision s’est trompée.')),
      h('div.ligneopt', {}, h('b', {}, 'Choix des pneus'), segment('Choix des pneus', Object.entries(PARIS), r.pari, (v) => (r.pari = v)), h('p', {}, r.pari === 'sec' ? 'L’équipage ignore la pluie annoncée : payant si elle ne vient pas.' : r.pari === 'pluie' ? 'L’équipage monte toujours de quoi affronter la boue, s’il y en a en stock.' : 'À chaque arrêt, l’équipage choisit les pneus en stock d’après la prévision du moment.'))));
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
      h('p.petit.ciel', { bulle: `Prévision ${mot('confiance', m.confiance)}` }, iconeMeteo(m.T, m.nuit, 18), ` ${phrase(m)}, ${mot('temperature', m.temp)}${m.nuit ? ', de nuit' : ''}`),
      h('div.reglages', {}, h('div', { 'data-q': q.i }, passe ? h('span.muet', {}, 'Déjà parcouru') : ''), boutonsAllure(p.al, (k) => { p.al = k; change(); }, passe), h('div.rang', {}, sel(p.pr, M.PRESSIONS.map((x, k) => [k, `Pression ${x.nom.toLowerCase()}`]), (v) => (p.pr = +v), passe, `Pression, secteur ${q.i + 1}`)), h('p.petit.muet', { 'data-pr': q.i })),
      pli(`s${q.i}`, 'Ce qui l’attend', null, traits(route(), q), h('ul.petit', {}, avis(q, m, route()).map((c) => h('li', {}, c))), h('button.discret.petit', { type: 'button', onclick: () => app.voirSecteur(q.i) }, 'Carte et roadbook')));
  }
  function carteBivouac(b, ici) {
    const p = plan.bivouacs[b.i], off = enCourse() && b.secteur <= ici, o = off || p.arret === 'non';
    return h('div.panneau.bivouac' + (off ? '.passe' : ''), {}, h('div', {}, h('h3', {}, `Bivouac ${b.nom}`), h('p.petit.muet', { 'data-b': b.i }, off ? 'Déjà passé' : '')),
      h('div.rang', {}, sel(p.arret, [['auto', 'Arrêt : auto'], ['oui', 'Arrêt : oui'], ['non', 'Ne pas s’arrêter']], (v) => (p.arret = v), off, 'Arrêt'), sel(p.plein, [['auto', 'Essence : auto'], [50, 'Essence à 50 %'], [75, 'Essence à 75 %'], [100, 'Plein']], (v) => (p.plein = v === 'auto' ? v : +v), o, 'Essence'),
        sel(p.pneu, [['auto', 'Pneus : auto'], ['garder', 'Garder les pneus'], ...C.PNEUS.map((x) => [x.id, `Pneus ${x.nom}`])], (v) => (p.pneu = v), o, 'Pneus'), sel(p.reparer, [['auto', 'Réparer : auto'], ['non', 'Ne pas réparer'], ['rapide', 'Réparation rapide'], ['complet', 'Réparation complète']], (v) => (p.reparer = v), o, 'Réparations'),
        sel(p.repos, [['auto', 'Repos : auto'], [0, 'Sans repos'], [20, 'Repos 20 min'], [40, 'Repos 40 min'], [60, 'Repos 1 h'], [90, 'Repos 1 h 30'], [120, 'Repos 2 h']], (v) => (p.repos = v === 'auto' ? v : +v), o, 'Repos')),
      h('label.rang.petit', { style: 'margin-top:10px' }, 'Ordre préparé', sel(p.rival, Object.entries(RIVAL), (v) => (p.rival = v), off, 'Ordre préparé pour ce bivouac')));
  }
  function majTemps() {
    if (!est) return; const hd = app.heureDepart();
    for (const x of zEtape.querySelectorAll('[data-q]')) { const q = est.secteurs.find((y) => y.i === +x.dataset.q); if (q) x.replaceChildren(h('b', {}, `Vers ${vers(app.passage(q.i))}`), `, rythme ${mot('rythme', q.vmoy / moyenne() - 1)}${q.al < plan.secteurs[q.i].al ? ' (allure baissée par la consigne météo)' : ''}, `, h(`span.risque.r${q.risque}`, {}, `risque ${RISQUES[q.risque].nom}`)); }
    for (const x of zEtape.querySelectorAll('[data-pr]')) x.textContent = est.reglages.includes(+x.dataset.pr) ? `Nouvelle pression : arrêt de ${minutes(M.dureeIncident('pression', C.fiche(setup)))} au bord du chemin.` : '';
    for (const x of zEtape.querySelectorAll('[data-b]')) { const b = route().bivouacs[+x.dataset.b]; if (enCourse() && b.secteur <= secteurActuel()) continue; const a = est.arrets.find((q) => q.b === b.i); x.textContent = a ? `Vers ${vers(hd + a.t / 3600)}, arrêt d’environ ${minutes(Math.max(60, Math.round(a.duree / 300) * 300 || 60))} : ${detailArret(a)}` : 'Pas d’arrêt prévu'; }
  }
  const moyenne = () => { const S = est.secteurs; return S.reduce((t, q) => t + q.vmoy, 0) / S.length; };
  const detailArret = (a) => [a.op.litres > 0 && 'essence', a.op.pneu >= 0 && `pneus ${C.PNEUS[a.op.pneu].nom.toLowerCase()}`, a.detail.reparation > 0 && (a.detail.reparation > 1500 ? 'grosses réparations' : a.detail.reparation > 600 ? 'réparations' : 'petites réparations'), a.op.repos > 0 && `repos ${a.op.repos} min`].filter(Boolean).join(', ') || 'contrôle rapide';

  // ---- Colonne de droite ----
  function dessinerResume() {
    if (!setup) return; const cout = C.coutSetup(setup), reste = C.BUDGET - cout, inscrit = !!app.meta.inscription, out = [];
    if (!enCourse()) out.push(h('div.panneau', {}, h('div.rang', {}, h('h3', {}, 'Budget'), h('b.pousse', { style: reste < 0 ? 'color:var(--grave)' : '' }, reste < 0 ? `Dépassé de ${-reste} k€` : `Reste ${reste} k€`)), h('div.barre', { style: 'margin-top:8px' }, h('i', { style: `width:${Math.min(100, (100 * cout) / C.BUDGET)}%;${reste < 0 ? 'background:var(--grave)' : ''}` }))));
    if (est) {
      const hd = app.heureDepart(), T0 = enCourse() ? app.moi.tDepart : 0, arr = hd + est.total / 3600, bas = est.min - T0, haut = est.max - T0, g = revue?.filter((x) => x.gravite === 3).length ?? 0, n = revue?.length ?? 0;
      out.push(h('div.panneau', {}, h('span.muet', {}, enCourse() ? 'Temps total probable' : 'Temps de course probable'), h('div.gros', {}, `${rond(bas)} à ${rond(haut)}`), h('div.fourchette', { 'aria-hidden': 'true' }, h('i', { style: `left:${(100 * (est.course - bas)) / (haut - bas)}%` })), h('p.petit.muet', {}, `Le plus probable : ${rond(est.course)}, arrivée vers ${vers(arr)}${arr >= 48 ? ' le surlendemain' : arr >= 24 ? ' le lendemain' : ''}. Rien n’est joué : fautes, avaries, météo et rivaux peuvent tout changer.`),
        h('div.niveaux', {}, echelle('global', danger(est)), echelle('sorties', est.sorties), echelle('crevaisons', est.crevaisons), niveau('Arrêts prévus', Math.min(5, est.arrets.length), String(est.arrets.length), { aide: `Environ ${duree(est.tempsArret)} à l’arrêt en tout` })),
        h('p', { style: 'margin:12px 0 0' }, !revue ? h('span.muet', {}, 'Relecture du plan…') : h('button', { type: 'button', style: 'width:100%', onclick: () => { page = 'plan'; dessiner(); zRevue.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, g ? `${g} danger${g > 1 ? 's' : ''} dans ton plan : voir` : n ? `${n} point${n > 1 ? 's' : ''} à regarder : voir` : 'Lecture du plan'))));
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

  /** Durée arrondie à la demi-heure : volontairement vague, pour que le plan se raisonne au lieu de se régler à la minute. */
  const rond = (x) => { const m = Math.round(x / 1800) * 30; return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };

  // ---- Lecture du plan : ce qui mérite réflexion, puis comparaison avec un repère choisi par le joueur ----
  const premierLibre = () => (enCourse() ? Math.max(0, secteurActuel()) : 0);
  function revoir() {
    clearTimeout(tRevue); if (revue || !est || absent()) return dessinerRevue(); const id = travail;
    tRevue = setTimeout(() => { if (id !== travail || !est) return; revue = lecture({ route: route(), f: C.fiche(setup), setup, plan, est, meteo: route().secteurs.map((q) => previsions(app, q)), k0: premierLibre(), enCourse: enCourse() }); dessinerRevue(); dessinerResume(); }, 250);
  }
  const NIVEAUX = { 3: ['danger', 'Danger'], 2: ['surveiller', 'À surveiller'], 1: ['savoir', 'À savoir'] };
  function dessinerRevue() {
    const out = [h('h2', {}, 'Lecture de ton plan'), h('p.muet.petit', {}, 'Ce que l’équipage remarque, et ce qui se joue. À toi de décider quoi en faire.')];
    if (!revue) out.push(h('p.muet', {}, 'Lecture en cours…'));
    else if (!revue.length) out.push(h('p', {}, 'Rien de particulier à signaler. Cela ne veut pas dire que c’est le meilleur plan.'));
    else out.push(h('div.points', {}, revue.map((d) => { const x = pli(`r${d.id}`, d.titre, NIVEAUX[d.gravite][1], h('p.petit', {}, d.constat, d.secteurs.length > 0 && h('span.muet', {}, ` ${ouSecteurs(d.secteurs)}.`.replace('….', '…'))), h('p.petit', {}, h('b', {}, 'En jeu : '), d.enjeu),
      h('div.rang', {}, d.secteurs.length > 0 && h('button.petit', { type: 'button', onclick: () => { allerEtape(Math.floor(d.secteurs[0] / SECTEURS_PAR_ETAPE), d.secteurs[0]); zEtape.scrollIntoView({ behavior: 'smooth' }); } }, 'Voir l’endroit'), h('button.discret.petit', { type: 'button', onclick: () => app.wiki(d.wiki) }, 'Comprendre'))); x.classList.add('point', NIVEAUX[d.gravite][0]); return x; })));
    zRevue.replaceChildren(...out); out.length = 0; const suivi = repere ? 'Repère posé' : 'Garde ton plan comme repère, change ce que tu veux, et regarde l’effet';
    if (!repere) out.push(h('button', { type: 'button', disabled: !est, onclick: () => { repere = { setup: structuredClone(setup), plan: structuredClone(plan) }; dessinerRevue(); } }, 'Garder ce plan comme repère'));
    else {
      const pareil = JSON.stringify([setup, plan]) === JSON.stringify([repere.setup, repere.plan]);
      out.push(pareil ? h('p.muet.petit', {}, 'Repère posé. Change une chose dans ton plan ou ta voiture pour voir la différence ici.') : est && h('div.remede', {}, h('span', {}, 'Ton plan actuel, face au repère'), balance(comparer(calculer(repere.setup, repere.plan), est))),
        h('div.rang', { style: 'margin-top:10px' }, !pareil && h('button', { type: 'button', onclick: () => { setup = structuredClone(repere.setup); plan = structuredClone(repere.plan); change(); } }, 'Revenir au repère'), h('button.discret', { type: 'button', onclick: () => { repere = null; dessinerRevue(); } }, 'Oublier le repère')));
    }
    out.push(h('p.petit.muet', {}, 'Le simulateur ne connaît ni la vraie météo, ni les avaries à venir, ni ce que feront les rivaux.')); zCompare.replaceChildren(pli('compare', 'Comparer deux plans', suivi, ...out.filter(Boolean)));
  }

  app.on('nouvelle', () => { est = null; travail++; etape = 0; vu = -1; page = 'voiture'; charger(); });
  app.on('course', (m) => { if (!setup || (m.inscription && !modifie)) charger(); if (app.vue === 'preparer') montrer(); });
  app.on('bilan', () => { if (app.vue === 'preparer') montrer(); });
  // En course, la frise et les heures suivent la voiture ; les cartes ne sont refaites qu'au changement de secteur.
  let premier = true, fini = false; app.on('moi', () => {
    if (app.vue !== 'preparer') return; dessinerDilemmes(); if (premier || absent() !== fini || secteurActuel() !== vu) { premier = false; return montrer(); } if (!fini && enCourse() && Math.abs(app.T - tEst) > 60 * Math.max(1, app.meta.vitesse)) estimerTout();
  });
  function montrer() {
    if (!setup) return; const k = secteurActuel(); if (enCourse() && k !== vu) { if (vu < 0 || etape === Math.floor(vu / SECTEURS_PAR_ETAPE)) etape = Math.max(0, Math.floor(k / SECTEURS_PAR_ETAPE)); vu = k; }
    if (enCourse()) est = null; fini = absent(); dessiner(); if (fini) return; est ??= calculer(); estimerTout();
  }
  return { montrer };
}
