// Une voiture : dynamique du véhicule, pilote IA, arrêts et incidents.
// Rien n'est scripté : le pilote ne connaît que volant, gaz et frein, et les pneus décident du reste.
import { STEP, rugosite, creux, eauGue, vGue, dangerEn, reliefDanger } from './route.js';
import { clamp, noise1 } from './rng.js';
import { meteo, temps, humiditePrevue } from './weather.js';
import * as M from './model.js';
import { choisir, regime, poussee, retenue, dureePassage, PASSAGE } from './boite.js';
import { parDefaut, repondreBot, rivauxProches, guetter, ordrePrepare, nomChoix, SUJETS } from './dilemmes.js';
import { COURSE, INCIDENTS, CEDER, REPOS, ERREURS, TALUS, DILEMMES, TERRAIN, SERVICE, BOTS } from './regles.js';

const G = M.G, NP = 64, DT = COURSE.pas;
const VOIES = [2, -2, 0.95, -0.95, 0.5, -0.5]; // ±2 : la trajectoire idéale décalée d'une largeur de voiture ; les autres : fraction de la largeur du chemin
export const HORS_COURSE = { attente: 1, fini: 1 };

export class Car {
  constructor({ id, nom, joueur = null, couleur = '#d33', numero = 1, f, setup, plan, rand, audace = 0.5 }) {
    Object.assign(this, { id, nom, joueur, couleur, numero, f, setup, plan, rand, audace });
    this.e = M.etatInitial(f, setup); this.e.pr = plan.secteurs[0].pr;
    this.etat = 'attente'; this.tDepart = 0; this.tFin = null;
    this.i = 0; this.s = 0; this.d = 0; this.x = 0; this.z = 0; this.psi = 0;
    this.vx = 0; this.vy = 0; this.r = 0; this.delta = 0; this.ax = 0; this.ay = 0;
    this.y = 0; this.vyh = 0; this.hg = null; this.comp = 0.1; this.air = 0;
    this.gaz = 0; this.frein = 0; this.u = 0; this.glisse = 0;
    this.k = 0; this.regime = 0; this.coupe = 0; this.tRapport = 0; this.appel = 0; this.nbRapports = 0; this.patine = 0; // boîte : rapport engagé (0 : première), régime, s de coupure restantes ; patine : part de la poussée que le sol ne prend pas ; appel : ce que le pilote demande au moteur, lissé
    this.pD = new Float32Array(NP); this.pK = new Float32Array(NP); this.cause = 0; this.prise = 5; this.tVoie = 0; this.aVoulu = 0; this.dvol = 0; this.Ya = 0; this.Yr = 0; this.appG = 0; this.qr = 0; this.qf = 0; this.pV = new Float32Array(NP); this.pI = 0; this.pH = 0; this.tr = null; this.voie = 0;
    this.c = { hum: 0, pluie: 0, nuit: 0, temp: 25, vis: 0, vent: 0, dir: 0, voile: 0, sable: 0, crue: 0, alt: 0, passees: 0 }; this.poussiere = 0;
    this.tPlan = 0; this.tCond = 0; this.bloque = null; this.tSuivi = 0; this.cede = 0;
    this.stop = null; this.op = null; this.finOp = 0; this.ordre = null; this.bivVu = -1;
    this.doute = 0; this.errD = 0; this.lu = new Map(); this.virI = 0; this.dangI = 0; this.navI = 0; this.man = null; this.sauve = 0;
    this.aide = 0; this.tBloque = 0; this.tTravers = 0; this.prochCrev = -Math.log(1 - rand()); this.cumCrev = 0;
    this.prochAv = -Math.log(1 - rand()); this.cumAv = 0; this.tRampe = 0; this.dilemmes = []; this.effet = null; this.tPouss = 0; this.finPouss = 0; this.bivDit = -1; this.dernierBiv = -1; this.malade = null; this.prochMal = -Math.log(1 - rand()); this.tGuet = 600; this.finLent = { crue: 0, ciel: 0 };
    this.chrono = []; this.passages = []; this.tArret = 0; this.journal = []; this.vmaxVue = 0; this.nbDoubles = 0;
    this.haltes = []; // arrêts terminés, visibles de tous : { g, km, t, d, pn }
    this.compte = {}; this.attendu = { crevaison: 0, avarie: 0, erreur: 0 }; this.nbSorties = 0; this.nbTetes = 0; this.kmMouilles = 0; // pour le bilan : [nombre, secondes] par arrêt, et incidents attendus en moyenne avec ces risques
  }

  noter(R, txt, type = 'info', prive = false) { this.journal.push({ t: R.t, s: this.s, txt, type }); if (this.journal.length > 500) this.journal.shift(); if (!prive) R.emit?.(this, txt, type); }

  placer(R, s, d) {
    const r = R.route, i = Math.min(r.N - 2, Math.floor(s / STEP));
    this.i = i; this.s = s; this.d = d; this.psi = r.TH[i];
    const u = s - i * STEP;
    this.x = r.X[i] + Math.cos(this.psi) * u - Math.sin(this.psi) * d; this.z = r.Z[i] + Math.sin(this.psi) * u + Math.cos(this.psi) * d;
    this.vx = this.vy = this.r = this.delta = this.dvol = this.Ya = this.Yr = 0; this.hg = null; this.voie = 0; this.tPlan = 0; this.pH = 0; this.tr = null; this.k = 0; this.coupe = 0;
  }

  // ---- Boucle principale ----
  step(R) {
    if (this.etat === 'attente') { if (R.t < this.tDepart) { if (this.ligne) this.avancerFile(R); return; } if (this.ligne) this.placer(R, this.ligne, 0); this.etat = 'course'; this.noter(R, 'prend le départ', 'depart'); }
    if (this.etat === 'fini') return;
    if (this.etat === 'arret') { this.vx = this.vy = this.r = this.gaz = this.k = this.regime = this.coupe = this.appel = 0; this.frein = 1; this.tArret += DT; if (R.t >= this.finOp) this.repartir(R); return; }
    if ((this.tCond -= DT) <= 0) this.conditions(R);
    if ((this.tPlan -= DT) <= 0) { this.tPlan = 0.2; this.anticiper(R); this.planifier(R); }
    if (this.man) this.manoeuvrer(R); else { this.piloter(R); this.physique(R); }
    this.suivre(R);
  }

  /** Avant le départ : chacun avance au pas derrière la voiture qui le précède, jusqu'à la ligne. */
  avancerFile(R) {
    let but = this.ligne;
    for (const o of R.cars) if (o.tDepart < this.tDepart && o.s < this.ligne + 40) but = Math.min(but, o.s - this.ecartFile);
    const v = Math.min(3.5, this.vx + 1.2 * DT, Math.sqrt(2 * Math.max(0, but - this.s))); this.frein = v < this.vx || v < 0.05 ? 1 : 0; this.gaz = this.frein ? 0 : 0.2;
    if (v * DT < 1e-4) { this.vx = 0; return; }
    this.placer(R, this.s + v * DT, 0); this.vx = v;
  }

  conditions(R) {
    this.tCond = 2;
    const m = meteo(R.route, this.s, R.heureDepart + R.t / 3600, this._m ??= {});
    const c = this.c; c.hum = m.humide; c.pluie = m.pluie; c.nuit = m.nuit; c.temp = m.temp; c.vent = m.vent; c.voile = m.voile; c.sable = m.sable; c.crue = m.crue; c.dir = m.dir; c.alt = m.alt;
    c.passees = 0; for (const o of R.cars) if (o !== this && o.s > this.s + 20) c.passees++; // traces, ornières et gravier déjà balayé
    const T = temps(m); if (T.gene && T.id !== this.ciel && R.t > (this.tCiel ?? 0)) { this.tCiel = R.t + 900; this.noter(R, `entre dans ${T.dans}`, 'info'); } this.ciel = T.id;
    // Le pilote n'a que des estimations : plus les conditions sont dures, plus elles sont incertaines
    this.doute = M.incertitude(this.f, this.e, c, this.dens || 0);
    this.errD = noise1(R.t / 5, this.id + 57) * this.doute * ERREURS.placement;
  }

  /** Lecture d'un virage ou d'un danger : l'erreur est tirée une seule fois, à la première vue. 0 = juste ; positif = trop optimiste. */
  lecture(cle) { let x = this.lu.get(cle); if (x === undefined) { if (this.lu.size > 60) for (const k of this.lu.keys()) { this.lu.delete(k); if (this.lu.size < 40) break; } this.lu.set(cle, (x = M.ecartHumain(this.rand))); } return x; }

  secteur(R) { return Math.min(R.route.secteurs.length - 1, Math.floor(this.s / R.route.secteurs[0].s1)); }
  allure(R) {
    let a = M.allureTenue(this.plan, this.secteur(R), this.c, this.ordre?.al);
    if (this.effet) a = clamp(a + this.effet.al, 0, 4);
    const ciel = this.dilemme('ciel')?.choix; if (ciel === 'forcer' || ciel === 'lever') a = clamp(a + (ciel === 'forcer' ? 1 : -1), 0, 4);
    if (this.malade && this.dilemme('malade')?.choix === 'menager') a = Math.max(0, a - 1);
    if (this.e.avarie) { const q = this.dilemme('avarie'); if (q && q.choix !== 'risquer') a = Math.min(a, 1); } // tant que rien n'est décidé, le pilote lève le pied
    return a;
  }

  /** Prochain gué en crue à moins de `dist` mètres, ou null. */
  eauHaute(R, dist) { if (this.c.crue < TERRAIN.haute) return null; const L = R.route.dangers; for (let k = this.dangI; k < L.length && L[k].s < this.s + dist; k++) if (L[k].forme === 'gue') return L[k]; return null; }

  // ---- Dilemmes et avaries ----
  dilemme(genre) { return this.dilemmes.find((d) => d.genre === genre); }
  demander(R, d) {
    d.choix = null; d.depuis = R.t; if (DILEMMES.delai[d.genre]) d.fin = R.t + DILEMMES.delai[d.genre];
    if (!this.joueur) d.fin = Math.min(d.fin ?? Infinity, R.t + 5 + 25 * this.rand());
    this.dilemmes.push(d); if (this.joueur) R.onQuestion?.(this, d);
  }
  retirer(genre) { this.dilemmes = this.dilemmes.filter((d) => d.genre !== genre); }
  /** Réponse du joueur, de l'ordinateur ou de la consigne. */
  trancher(R, genre, choix, auto = false) {
    const d = this.dilemme(genre); if (!d) return; d.choix = choix; d.auto = auto; this.tPlan = 0;
    if (this.joueur) this.noter(R, `${auto ? 'consigne appliquée' : 'ta décision'}, ${SUJETS[genre]} : ${nomChoix(genre, choix)}`, 'decision', true);
    if (genre === 'poussiere') { this.effet = choix === 'suivre' ? null : { al: choix === 'attaquer' ? 1 : -1, jusque: R.t + DILEMMES.effet[choix], autre: d.autre }; this.retirer(genre); }
  }
  /** Avaries, questions à poser et réponses en retard. Appelé toutes les 0,2 s. */
  vivre(R, dt) {
    const e = this.e, { route } = R, al = this.allure(R), i = this.i;
    const gue = route.DG[i] && route.dangers[route.DG[i] - 1].forme === 'gue'; this.c.eau = gue && this.c.crue > 0 ? M.noyade(this.c.crue, this.vx) : 0;
    if (e.avarie) M.aggraver(e, dt, al < 2);
    else {
      this.retirer('avarie'); const T = M.tauxAvaries(this.f, e, al, route.RO[i], route.SF[i], this.c); let somme = 0; for (const x of T) somme += x;
      if (this.vx > 5) this.attendu.avarie += (somme * dt) / 3600;
      if (this.vx > 5 && (this.cumAv += (somme * dt) / 3600) > this.prochAv) {
        this.cumAv = 0; this.prochAv = -Math.log(1 - this.rand()); let u = this.rand() * somme, k = 0; while (k < T.length - 1 && (u -= T[k]) > 0) k++;
        e.avarie = M.tirerAvarie(k, this.rand); const o = M.PANNES[k].organe; e.dmg[o] = Math.min(1, e.dmg[o] + 0.05); this.noter(R, `signale : ${M.PANNES[k].nom.toLowerCase()}`, 'incident'); this.demander(R, { genre: 'avarie' });
      }
    }
    // Coincé dans la poussière d'un autre
    if (this.effet && (R.t > this.effet.jusque || (this.effet.al > 0 && R.cars[this.effet.autre]?.s < this.s - 60))) this.effet = null;
    if (this.dens > DILEMMES.poussiere.dens && this.devant && !this.stop) this.tPouss += dt; else { this.tPouss = Math.max(0, this.tPouss - dt); if (!this.tPouss && !this.effet) this.retirer('poussiere'); }
    if (this.devant && this.tPouss > DILEMMES.poussiere.duree && R.t > this.finPouss && !this.dilemme('poussiere')) { this.finPouss = R.t + DILEMMES.poussiere.silence; this.demander(R, { genre: 'poussiere', autre: this.devant.id }); }
    // Un bivouac approche, et des concurrents sont dans le même groupe
    const b = route.bivouacs[this.bivDit + 1];
    if (b && b.s - this.s < DILEMMES.annonce) { this.bivDit = b.i; const rivaux = rivauxProches(R, this, b); if (rivaux.length && b.s > this.s + 2000) this.demander(R, { genre: 'bivouac', b: b.i, rivaux, attente: this.attenteBivouac(R, b) }); }
    const q = this.dilemme('bivouac'); if (q) { if (q.b <= this.bivVu) this.retirer('bivouac'); else if (Math.floor(R.t) % 10 === 0) { q.rivaux = rivauxProches(R, this, route.bivouacs[q.b]); q.attente = this.attenteBivouac(R, route.bivouacs[q.b]); } }
    this.c.pas = (this.dilemme('crue')?.choix ?? this.plan.regles.crue) !== 'foncer'; this.lents(R, dt);
    for (const d of this.dilemmes) if (!d.choix && (R.t > (d.fin ?? Infinity) || this.s > (d.limite ?? Infinity))) this.trancher(R, d.genre, this.joueur ? parDefaut(d, this.plan.regles, e.avarie) : repondreBot(d, this, route), true);
  }

  /** Dilemmes lents : crue et mauvais temps annoncés, équipier malade. */
  lents(R, dt) {
    const e = this.e, X = DILEMMES.malade;
    if (this.malade) {
      e.fatigue = Math.min(1, e.fatigue + (dt / M.VEILLE) * X.fatigue); const q = this.dilemme('malade'); this.malade.reste -= q?.choix === 'menager' ? dt / X.menage : dt;
      if (this.malade.reste <= 0) { this.malade = null; this.retirer('malade'); this.noter(R, 'l’équipier malade va mieux', 'info', true); }
    } else if ((this.prochMal -= (dt * X.parHeure) / 3600) <= 0) {
      this.prochMal = -Math.log(1 - this.rand()); this.malade = { reste: 3600 * (X.duree[0] + (X.duree[1] - X.duree[0]) * this.rand() ** 1.5) }; this.noter(R, 'a un équipier malade', 'incident'); this.demander(R, { genre: 'malade', fin: R.t + X.delai });
    }
    for (const g of ['crue', 'ciel']) { const d = this.dilemme(g); if (d && this.s > (d.s1 ?? d.s0)) this.retirer(g); }
    if (R.t < this.tGuet) return; this.tGuet = R.t + 120;
    for (const g of ['crue', 'ciel']) if (!this.dilemme(g) && R.t > this.finLent[g]) { const d = guetter(R.route, this.s, R.heureDepart + R.t / 3600, g); if (d) { this.finLent[g] = R.t + DILEMMES.lent.silence; this.demander(R, d); } }
  }

  // ---- Décisions du copilote et de l'équipe ----
  anticiper(R) {
    const { route } = R, e = this.e;
    const k = this.secteur(R);
    if (this.ordre && this.ordre.jusque <= k) this.ordre = null;
    this.vivre(R, 0.2);
    if (!this.stop) {
      const b = route.bivouacs.find((x) => x.s - this.s > 0 && x.s - this.s < 700 && x.i > this.bivVu);
      if (b) {
        this.bivVu = b.i;
        const D = this.dilemme('bivouac'), suite = route.bivouacs[b.i + 1]?.s ?? route.total, juste = e.fuel < M.besoinEssence(route, this.plan, this.f, this.s, suite) * 1.1;
        let q = D?.choix; const attente = this.attenteBivouac(R, b), pret = ordrePrepare(this.plan.bivouacs[b.i].rival, q ? [] : rivauxProches(R, this, b), juste, attente); if (!q && pret !== 'plan') { q = pret; this.noter(R, `ordre préparé pour ce bivouac : ${nomChoix('bivouac', q)}`, 'decision', true); }
        if (!this.joueur && !q && attente > BOTS.file && !juste && !e.avarie && e.usure < 0.6 && e.fatigue < 0.6) q = 'passer';
        // Un choix du joueur change ce seul bivouac, le temps de cette décision
        const P = this.plan, r = P.regles, ici = (x, regles = r) => ({ ...P, bivouacs: P.bivouacs.map((y, i) => (i === b.i ? { ...y, ...x } : y)), regles }), dort = this.malade && this.dilemme('malade')?.choix === 'repos';
        const plan = dort && q !== 'passer' ? ici({ arret: 'oui', repos: Math.max(DILEMMES.malade.repos, +P.bivouacs[b.i].repos || 0) }) : q === 'arreter' ? ici({ arret: 'oui' }, { ...r, pneus: r.pneus * 0.55, reparer: r.reparer * 0.5, repos: r.repos * 0.6 }) : P;
        const op = q === 'passer' ? null : M.decisionBivouac(route, plan, this.f, e, b.i, humiditePrevue(route, b, R.heureDepart + R.t / 3600));
        if (op) this.dernierBiv = b.i; if (op) this.stop = { s: b.s - 110 + (this.id % 14) * 16, aire: true, genre: 'bivouac', op, nom: b.nom, b: b.i };
      }
    }
    if (!this.stop) {
      const urg = this.plan.regles.urgence / 100, pire = M.ORGANES.reduce((a, o) => (e.dmg[o.id] > e.dmg[a.id] ? o : a));
      if (e.creve && e.secours > 0) this.arreterIci(R, 'crevaison', 45);
      else if (e.creve) this.arreterIci(R, 'meche', 45);
      else if (e.dmg[pire.id] >= Math.max(urg, 0.6)) this.arreterIci(R, 'mecanique', 80);
      else if (e.avarie && this.dilemme('avarie')?.choix === 'reparer') this.arreterIci(R, 'avarie', 120);
      else if (this.demande === 'mecanique' || this.demande === 'repos') { this.arreterIci(R, this.demande, 120); this.demande = null; }
      else if (this.dilemme('crue')?.choix === 'attendre' && !this.dilemme('crue').attendu && this.eauHaute(R, 320)) { this.dilemme('crue').attendu = true; this.arreterIci(R, 'attente', Math.max(20, this.eauHaute(R, 320).s - this.s - 40)); }
      else if (this.pressionVoulue(R) !== e.pr) this.arreterIci(R, 'pression', 60);
    }
    while (this.virI < route.virages.length && route.virages[this.virI].s + route.virages[this.virI].len + 10 < this.s) this.virI++;
    while (this.dangI < route.dangers.length && route.dangers[this.dangI].s + route.dangers[this.dangI].len + 5 < this.s) this.dangI++;
    // Bifurcations : une mauvaise lecture oblige à faire demi-tour
    while (this.navI < route.nav.length && route.nav[this.navI].s < this.s) {
      const g = route.nav[this.navI++];
      const pErr = M.effetTraces(R.cars.filter((o) => o !== this && o.s > g.s + 20).length, this.c.hum) * M.risqueErreur(e.fatigue, this.c, g.diff) * (this.malade ? DILEMMES.malade.nav : 1); this.attendu.erreur += Math.min(1, pErr);
      if (!this.stop && this.rand() < pErr) this.arreterIci(R, 'erreur', 60);
    }
  }

  /** Secondes à attendre à ce bivouac avant qu'un poste d'assistance se libère, si on y arrivait maintenant. */
  attenteBivouac(R, b) { const L = R.cars.filter((o) => o !== this && o.etat === 'arret' && o.op.genre === 'bivouac' && o.op.b === b.i && o.op.finService > R.t).map((o) => o.op.finService - R.t).sort((x, y) => x - y); return L.length < SERVICE.postes ? 0 : L[L.length - SERVICE.postes]; }

  /** Pression demandée par le plan. On regarde un peu devant : au changement de secteur, elle doit déjà être bonne. */
  pressionVoulue(R) { const S = R.route.secteurs; return this.plan.secteurs[Math.min(S.length - 1, Math.floor((this.s + 400) / S[0].s1))].pr; }

  arreterIci(R, genre, dist) {
    const lim = R.route.total - 200; if (this.s + dist > lim) return;
    const l = Math.max(dist, this.vx * this.vx / 5 + 15); let s = this.s + l, r = Math.min(65, l - 16); // r : longueur pour se ranger
    // Place déjà prise au bord du chemin : on se gare juste après, une fois la voiture arrêtée dépassée
    const garees = R.cars.filter((o) => o !== this && (o.etat === 'arret' ? !o.op.aire : o.stop && !o.stop.aire)).map((o) => (o.etat === 'arret' ? o.s : o.stop.s)).sort((a, b) => a - b);
    for (const p of garees) if (p > s - r - 14 && p < s + 14) { s = Math.max(s, p + 30); r = Math.min(r, 16); }
    this.stop = { s: Math.min(s, lim), genre, l: r };
  }

  commencerArret(R) {
    const st = this.stop, e = this.e, f = this.f;
    let dur = st.genre === 'bivouac' ? 0 : M.dureeIncident(st.genre, f, { dmg: e.dmg, avarie: !!e.avarie, hasard: this.rand }), txt = '';
    if (st.genre === 'bivouac') {
      const det = M.dureeArret(f, e, st.op, this.attenteBivouac(R, { i: st.b })); dur = det.total; st.attente = det.attente; st.finService = R.t + det.attente + det.service;
      const l = []; if (st.op.litres > 0) l.push('essence'); if (st.op.pneu >= 0) l.push('pneus'); if (det.reparation) l.push('réparations'); if (st.op.repos) l.push(`repos ${st.op.repos} min`);
      txt = `s’arrête au bivouac ${st.nom} (${l.join(', ') || 'contrôle'})${det.attente > 60 ? `, ${Math.round(det.attente / 60)} min d’attente` : ''}`;
    } else if (st.genre === 'crevaison') txt = 'change une roue au bord du chemin';
    else if (st.genre === 'meche') txt = 'répare un pneu à la mèche, plus de roue de secours';
    else if (st.genre === 'mecanique') txt = 'répare la mécanique au bord du chemin';
    else if (st.genre === 'avarie') txt = `s’arrête pour réparer : ${M.PANNES[e.avarie?.k ?? 0].nom.toLowerCase()}`;
    else if (st.genre === 'panne') txt = 'est en panne sèche et attend l’assistance';
    else if (st.genre === 'erreur') txt = 'se trompe de chemin et doit faire demi-tour';
    else if (st.genre === 'enlise') txt = 'est planté et sort les plaques';
    else if (st.genre === 'pression') txt = `s’arrête pour ${this.pressionVoulue(R) < e.pr ? 'dégonfler' : 'regonfler'} les pneus`;
    else if (st.genre === 'attente') txt = 'attend que l’eau baisse devant un gué';
    else if (st.genre === 'repos') txt = `fait une pause de ${Math.round(dur / 60)} minutes`;
    this.etat = 'arret'; this.op = { ...st, debut: R.t, dur }; this.finOp = R.t + dur; this.stop = null; this.bloque = null;
    this.noter(R, txt, ['bivouac', 'repos', 'pression', 'attente'].includes(st.genre) ? 'arret' : 'incident');
  }

  repartir(R) {
    const g = this.op.genre, e = this.e, q = (this.compte[g] ??= [0, 0]); q[0]++; q[1] += R.t - this.op.debut;
    if (this.op.attente) { const f = (this.compte.file ??= [0, 0]); f[0]++; f[1] += Math.min(this.op.attente, R.t - this.op.debut); }
    if (g === 'bivouac') { M.appliquerArret(this.f, e, this.op.op); if (this.malade && this.op.op.repos >= DILEMMES.malade.repos) this.malade.reste = 0; }
    else if (g === 'crevaison') { e.creve = 0; e.secours--; e.usure *= 0.8; }
    else if (g === 'meche') e.creve = 0;
    else if (g === 'mecanique') for (const o of M.ORGANES) { e.dmg[o.id] = Math.min(e.dmg[o.id], INCIDENTS.mecanique.cible); e.avarie = null; }
    else if (g === 'avarie' && e.avarie) { const o = M.PANNES[e.avarie.k].organe; e.dmg[o] = Math.min(e.dmg[o], INCIDENTS.avarie.cible); e.avarie = null; }
    else if (g === 'panne') e.fuel = Math.min(this.f.res, INCIDENTS.panne.litres);
    else if (g === 'repos' || g === 'attente') e.fatigue *= Math.exp(-INCIDENTS[g].base / 60 / REPOS.constante);
    this.haltes.push({ g, km: Math.round(this.s / 1000), t: Math.round(this.op.debut), d: Math.round(R.t - this.op.debut), pn: g === 'bivouac' && this.op.op.pneu >= 0 ? e.pneu : null });
    if (g !== 'erreur' && g !== 'enlise') e.pr = this.pressionVoulue(R); // tout arrêt laisse le temps de régler les pneus
    this.aide = R.t + (this.op.cote ? 50 : 25); // on pousse pour repartir
    if (g === 'enlise' && !this.op.cote) { if (++this.sauve > 3) { this.sauve = 0; this.placer(R, this.s, clamp(this.d, 1 - R.route.HW[this.i], R.route.HW[this.i] - 1)); R.nbSecours = (R.nbSecours || 0) + 1; } else this.man = { sens: -1, s: this.s, l: 0, t: 0 }; }
    this.etat = 'course'; this.op = null; this.tPlan = 0; this.pH = 0; this.tr = null; this.tBloque = 0; this.tTravers = 0;
    if (g === 'bivouac') this.noter(R, 'quitte le bivouac', 'info');
  }

  // ---- Choix de trajectoire ----
  /** Raccord entre la trajectoire suivie et la voie `w`. Il part de la trajectoire prévue, pas de la position réelle :
   *  le volant corrige les petits écarts, et le pilote ne se croit pas dans un virage plus serré dès que la voiture dérive. */
  raccord(R, w, cible, i0, v) {
    const pD = this.pD, k = i0 - this.pI, ec = this.pH ? Math.abs(this.d - this.lire(pD, this.s)) : 9, suivi = ec < 1.4 && k >= 0 && k + 2 < this.pH;
    if (suivi && this.tr && w === this.voie) return this.tr;
    // Longueur du raccord : un changement de file ne doit demander qu'une part de l'adhérence, sinon la voiture part en travers
    const ecart = Math.abs((suivi ? pD[k] : this.d) - cible(i0)), L = clamp(v * Math.max(1.7, Math.sqrt((5.8 * ecart) / (0.4 * this.prise))), 16, 190);
    if (suivi) {
      const a = pD[k] - cible(i0), b = pD[k + 1] - cible(i0 + 1), c = pD[k + 2] - cible(i0 + 2);
      return { s: i0 * STEP, L, e: a, p: clamp((4 * b - 3 * a - c) / (2 * STEP), -0.35, 0.35), a: clamp((a - 2 * b + c) / (STEP * STEP), -0.02, 0.02) };
    }
    const { TH, N } = R.route, i = this.i, u = this.s / STEP - i, i1 = Math.min(N - 2, i + 1), c0 = cible(i), pente = (cible(i1) - c0) / STEP, cap = this.psi + Math.atan2(this.vy, v) - TH[i] - (TH[i1] - TH[i]) * u;
    return { s: this.s, L, e: this.d - c0 - pente * u * STEP, p: clamp(Math.tan(clamp(cap, -0.6, 0.6)) - pente, -0.35, 0.35), a: 0 };
  }
  lire(A, s) { const u = clamp(s / STEP - this.pI, 0, this.pH - 1.001), n = Math.floor(u); return A[n] + (A[n + 1] - A[n]) * (u - n); }

  /** Construit une trajectoire vers la voie `w` (0 = idéale) et en évalue le temps. */
  essai(R, w, D, V, H, al, pr, sg) {
    const { route } = R, { LINE, K, HW, SF, KV, GR, N } = route, f = this.f, e = this.e, i0 = this.i + 1, v = Math.max(this.vx, 3), c = this.c;
    const marge = f.larg / 2 + 0.1, ecart = Math.sign(w) * (f.larg + 0.75), cible = (j) => (w === 0 ? LINE[j] : Math.abs(w) > 1 ? clamp(LINE[j] + ecart, marge - HW[j], HW[j] - marge) : w * (HW[j] - marge));
    const T = (this.essaiTr = this.raccord(R, w, cible, i0, v));
    const st = this.stop, lStop = st?.l ?? 65, dStop = st ? (st.aire ? HW[Math.min(N - 1, Math.round(st.s / STEP))] + 5.5 : HW[Math.min(N - 1, Math.round(st.s / STEP))] + 0.75) : 0;
    for (let n = 0; n < H; n++) {
      const j = Math.min(N - 2, i0 + n), u = ((i0 + n) * STEP - T.s) / T.L;
      let d = cible(j);
      if (u < 1) { const u2 = u * u, u3 = u2 * u, u4 = u3 * u, u5 = u4 * u; d += T.e * (1 - 10 * u3 + 15 * u4 - 6 * u5) + T.p * T.L * (u - 6 * u3 + 8 * u4 - 3 * u5) + 0.5 * T.a * T.L * T.L * (u2 - 3 * u3 + 3 * u4 - u5); }
      if (st?.aire) { // voie d'accès le long du chemin, puis on tourne vers son emplacement
        const r = st.s - j * STEP, q = clamp((95 - r) / 50, 0, 1), p = clamp((20 - r) / 16, 0, 1);
        d += (dStop - 3.6 - d) * q * q * (3 - 2 * q); d += 3.6 * p * p * (3 - 2 * p);
      } else if (st) { const q = clamp(1 - (st.s - 8 - j * STEP) / lStop, 0, 1); if (q > 0) d += (dStop - d) * q * q * (3 - 2 * q); }
      D[n] = d;
    }
    // Ce que le pilote croit de chaque virage et de chaque danger. Une fois dedans, il sent la voiture et sait à quoi s'en tenir.
    const { virages, dangers } = route, EST = this._est ??= new Float32Array(NP), sent = this.s + ERREURS.sentir * v; let iv = this.virI, idg = this.dangI;
    // Courbure de la trajectoire, lissée sur la longueur de la voiture : un pilote ne réagit pas à chaque caillou
    const KA = this._ka ??= new Float32Array(NP), MU = this._mu ??= new Float32Array(NP);
    for (let n = 0; n < H; n++) { const m = clamp(n, 1, H - 2), j = Math.min(N - 2, i0 + n); KA[n] = K[j] / (1 - K[j] * D[n]) + clamp((D[m + 1] - 2 * D[m] + D[m - 1]) / (STEP * STEP), -0.06, 0.06); }
    for (let n = 0; n < H; n++) {
      const j = Math.min(N - 2, i0 + n), d = D[n], kap = (KA[Math.max(0, n - 1)] + 2 * KA[n] + KA[Math.min(H - 1, n + 1)]) / 4;
      const fond = route.RB[j] + creux(SF[j], c); let ro = rugosite(route, j, d, c); const sj = j * STEP;
      while (iv < virages.length - 1 && virages[iv].s + virages[iv].len + 10 < sj) iv++;
      while (idg < dangers.length - 1 && dangers[idg].s + dangers[idg].len + 5 < sj) idg++;
      const croit = (EST[n] = virages[iv] && virages[iv].s > sent ? Math.exp(this.doute * this.lecture(iv)) : 1);
      if (ro > fond && dangers[idg] && dangers[idg].s > sent) ro = fond + (ro - fond) * Math.exp(-ERREURS.dangers * this.doute * this.lecture(-1 - idg));
      const bord = Math.abs(d) - HW[j]; if (bord > 0) ro += 0.25;
      // En pente, retenir ou pousser la voiture prend sa part d'adhérence : il en reste moins pour tourner
      const muj = M.adherence(f, e, SF[j], pr, c), pousse = Math.min(0.8, (GR[j] < 0 ? 1.25 * Math.max(0, -GR[j] - 0.03) : GR[j]) / muj), kapE = kap / Math.sqrt(1 - pousse * pousse);
      let lim = M.vLimite(f, e, al, pr, ro, KV[j], SF[j], kapE / croit, c); if (route.DG[j]) lim = Math.min(lim, vGue(route, j, this.c));
      if (bord > 0.5) lim = Math.min(lim, 16 - 5 * Math.min(2, bord)); // hors du chemin, on revient doucement
      if (w !== 0) lim *= 0.985; // hors trajectoire, la surface est moins propre
      if (st) { const r = st.s - j * STEP; lim = Math.min(lim, r > 0 ? Math.sqrt(2 * 2.4 * r) + 0.5 : 0); }
      if (st?.aire) lim = Math.min(lim, 19);
      V[n] = lim; MU[n] = kap;
    }
    const frein = 0.55 * (M.ALLURES[al].grip / 0.77) * G;
    // En remontant depuis la fin : freiner avant le virage, et seulement avec l'adhérence que l'appui laisse libre
    for (let n = H - 2; n >= 0; n--) {
      const mu = M.adherence(f, e, SF[Math.min(N - 1, i0 + n)], pr, c) * EST[n], lat = Math.min(1, (V[n + 1] ** 2 * Math.abs(MU[n])) / (mu * G));
      const w2 = Math.sqrt(V[n + 1] ** 2 + 2 * STEP * Math.max(0.6, frein * mu * Math.max(0.2, Math.sqrt(1 - lat * lat)) + G * Math.min(0, GR[Math.min(N - 1, i0 + n)]))); // en descente, on freine plus tôt
      if (w2 < V[n]) V[n] = w2;
    }
    // Temps de parcours et rencontres prévues avec les autres
    let t = 0, vv = v, cout = 0, bl = null, vb = 1e9; const amax = 0.7 * M.puissance(f, e, c) / f.masse;
    for (let n = 0; n < H; n++) {
      vv = Math.min(V[n], vb, Math.sqrt(vv * vv + 2 * STEP * Math.min(amax / vv, 4))); if (vv < 1) vv = 1;
      t += STEP / vv;
      const sj = (i0 + n) * STEP;
      if (!bl) for (let q = 0; q < sg.length; q++) {
        const o = sg[q], so = o.s + o.vs * t;
        if (Math.abs(so - sj) > 6.2) continue;
        const j = Math.min(N - 1, i0 + n), jo = o.i;
        const dO = clamp(o.d + (o.ligne ? LINE[j] - LINE[jo] : 0), -HW[j] - 2, HW[j] + 2);
        if (Math.abs(dO - D[n]) > (f.larg + o.larg) / 2 + 0.3) continue;
        if (o.s < this.s - 1) { cout += 2.5; continue; }
        bl = o; vb = Math.max(o.vs * 0.98, 0.5);
      }
    }
    return { t: t + cout, bl };
  }

  /** Décélération que le pilote peut tenir ici, en m/s² : faible sur sol glissant et en descente. */
  freinage(R, al) {
    const { route } = R, n = Math.min(route.N - 1, this.i + 8);
    return 0.55 * (M.ALLURES[al].grip / 0.77) * this.prise + G * Math.min(0, route.GR[this.i], route.GR[n]);
  }

  planifier(R) {
    const { route } = R, al = this.allure(R), pr = this.e.pr, v = Math.max(this.vx, 3);
    const freine = clamp(this.freinage(R, al) * 0.8, 1.2, 3.3), H = clamp(Math.round((v * v) / (2 * freine) / STEP) + 9, 12, NP); // on regarde aussi loin qu'il faut pour s'arrêter
    // Voisins proches et poussière
    const sg = this._sg ??= []; sg.length = 0;
    let vis = 0, dens = 0, devant = null; this.derriere = null;
    for (const o of R.cars) {
      if (o === this || o.etat === 'attente' || o.etat === 'fini') continue;
      const g = o.s - this.s; if (g < -45 || g > 330) continue;
      if (g < 0 && o.etat === 'course' && (!this.derriere || o.s > this.derriere.s)) this.derriere = o;
      if (g > -14 && !(o.etat === 'arret' && o.op.aire)) sg.push({ s: o.s, vs: Math.max(0, o.vx * Math.cos(o.psi - route.TH[o.i])), d: o.d, i: o.i, larg: o.f.larg, ligne: o.etat === 'course' && o.voie === 0, car: o });
      if (g > 6 && g < 250 && o.vx > 4) { const q = o.poussiere * Math.exp(-g / 80) * (1 - this.c.vent * (0.35 + 0.5 * Math.abs(Math.sin(this.c.dir - route.TH[this.i])))) * (Math.abs(o.d - this.d) > 2.2 && g < 25 ? 0.3 : 1); if (q > dens) { dens = q; devant = o; } }
    }
    this.dens = dens; this.devant = devant;
    if (dens > 0.08) vis = this.f.vmax * (1 - 0.62 * dens);
    this.c.vis = vis;
    const D = this._nD ??= new Float32Array(NP), V = this._nV ??= new Float32Array(NP), tD = this._tD ??= new Float32Array(NP), tV = this._tV ??= new Float32Array(NP);
    // Se ranger pour laisser passer plus rapide que soi
    if (this.cede > R.t && !this.stop) { this.essai(R, 0.97, D, V, H, al, pr, []); this.tr = this.essaiTr; for (let n = 0; n < H; n++) V[n] *= 0.72; this.voie = 0.97; this.bloque = null; }
    else {
      let best = this.essai(R, 0, D, V, H, al, pr, sg), voie = 0, tr = this.essaiTr;
      const fidele = R.t - this.tVoie < 1.5 ? 0.7 : 0.15; let bt = best.t - (this.voie === 0 ? fidele : 0); // on ne change pas d'avis toutes les secondes
      this.vLibre = V[Math.min(H - 1, 4)];
      this.bloque = best.bl?.car ?? null;
      if ((best.bl || this.voie !== 0 || sg.some((o) => Math.abs(o.s - this.s) < 14))) for (const w of VOIES) { // même avec un arrêt prévu : il peut y avoir une voiture garée avant
        const q = this.essai(R, w, tD, tV, H, al, pr, sg), t = q.t - (w === this.voie ? fidele : 0) + 0.05;
        if (t < bt) { bt = t; voie = w; tr = this.essaiTr; D.set(tD); V.set(tV); best = q; }
      }
      if (voie !== this.voie) this.tVoie = R.t; this.voie = voie; this.tr = tr;
      if (voie !== 0) this.bloque = best.bl?.car ?? null;
    }
    this.pD.set(D); this.pV.set(V); this.courbures(R, H); this.cause = this.raison(R, V, H, al, pr); this.pI = this.i + 1; this.pH = H;
    // Courtoisie : un signal sonore prévient quand une voiture plus rapide est collée derrière
    const o = this.derriere;
    if (o && this.s - o.s < 38 && o.bloque === this && !this.stop) {
      this.tSuivi += 0.2;
      if (this.tSuivi > CEDER[this.plan.regles.duel]) { this.cede = R.t + 14; this.tSuivi = 0; }
    } else this.tSuivi = Math.max(0, this.tSuivi - 0.1);
  }

  /** Courbure de la trajectoire retenue, pour le volant. */
  courbures(R, H) {
    const { K, N } = R.route, D = this.pD, i0 = this.i + 1, A = this._ka;
    for (let n = 0; n < H; n++) { const m = clamp(n, 1, H - 2), j = Math.min(N - 2, i0 + n); A[n] = K[j] / (1 - K[j] * D[n]) + clamp((D[m + 1] - 2 * D[m] + D[m - 1]) / (STEP * STEP), -0.06, 0.06); }
    for (let n = 0; n < H; n++) this.pK[n] = (A[Math.max(0, n - 1)] + 2 * A[n] + A[Math.min(H - 1, n + 1)]) / 4;
  }
  /** Ce qui oblige à ralentir devant : sert à l'expliquer aux joueurs. */
  raison(R, V, H, al, pr) {
    if (this.stop) return 7;
    if (this.bloque && this.bloque.s - this.s < 45) return 5;
    let m = 0; while (m < H - 1 && V[m + 1] < V[m] - 0.02) m++; // premier creux du profil de vitesse
    if (V[m] > this.vx + 1.5 || (V[m] > this.vx - 1 && m > 0)) return 0;
    const { route } = R, j = Math.min(route.N - 2, this.i + 1 + m), f = this.f, e = this.e, c = { hum: this.c.hum, passees: this.c.passees, crue: this.c.crue, nuit: 0, pluie: 0, vis: 0 }, ro = rugosite(route, j, this.pD[m], c);
    const l = [M.vLimite(f, e, al, pr, 0, 0, route.SF[j], this.pK[m], c), Math.min(vGue(route, j, this.c), M.vLimite(f, e, al, pr, ro, 0, route.SF[j], 0, c)), M.vLimite(f, e, al, pr, 0, route.KV[j], route.SF[j], 0, c), M.vLimite(f, e, al, pr, 0, 0, route.SF[j], 0, this.c)], k = l.indexOf(Math.min(...l));
    return k === 1 ? (ro > route.RB[j] + creux(route.SF[j], c) ? 2 : 3) : [1, 0, 4, 6][k];
  }

  // ---- Volant, gaz, frein ----
  piloter(R) {
    const { route } = R, v = Math.max(this.vx, 1), f = this.f, b = f.L - f.a, si = route.SF[this.i];
    const lire = (A, s) => this.lire(A, s), hum = this.c.hum, prise = M.adherence(f, this.e, si, this.e.pr, this.c) * G;
    // Écarts de position et de cap par rapport à la trajectoire prévue. Le cap est celui de la marche, pas celui de la caisse.
    const u = this.s / STEP - this.i, th = route.TH[this.i] + (route.TH[this.i + 1] - route.TH[this.i]) * clamp(u, 0, 1), Kr = route.K[this.i];
    const derive = this.vx > 3.5 ? Math.atan2(this.vy, this.vx) : 0, pente = (lire(this.pD, this.s + 5) - lire(this.pD, this.s)) / 5;
    let cap = this.psi + derive - th - Math.atan(pente / (1 - Kr * this.d)); cap -= Math.round(cap / (2 * Math.PI)) * 2 * Math.PI;
    const ec = this.d - lire(this.pD, this.s) - this.errD * Math.min(1, v / 20), Lc = 6 + 0.6 * v;
    // Courbure voulue : celle de la trajectoire là où la voiture sera quand les roues auront agi, plus un rappel doux vers la ligne
    const kv = lire(this.pK, this.s + 0.32 * v + 1) - (1.7 * Math.sin(clamp(cap, -1, 1))) / Lc - clamp(ec, -3, 3) / (Lc * Lc);
    this.prise = prise; const kmax = (0.94 * prise) / (v * v), kap = clamp(kv, -kmax, kmax), appui = Math.min(0.92, (Math.abs(kap) * v * v) / prise), sg = Math.sign(kap), [kf, kr] = M.TRAIN[si];
    // Braquage : l'angle géométrique du virage, plus ce que l'avant doit dériver de plus que l'arrière
    // À l'accélération et en montée, le poids quitte l'avant ; au freinage, le pneu tourne moins : il faut plus d'angle pour le même virage
    const alleg = clamp(1 - ((this.ax + G * route.GR[this.i]) * f.h) / (G * b), 0.6, 1.1), av = M.deriveePour(si, hum, Math.min(0.93, appui / alleg / Math.sqrt(1 - this.qf * this.qf))) / kf, ar = M.deriveePour(si, hum, Math.min(0.82, appui / Math.sqrt(1 - Math.min(0.5, this.qr * this.qr)))) / kr;
    let cible = Math.atan(f.L * kap), contre = 0;
    if (this.vx > 3.5) {
      const p = clamp((this.vx - 3.5) / 3, 0, 1); cible += (av - ar) * sg * p;
      // Contre-braquage : seulement quand l'arrière part plus loin que la glisse attendue
      const exces = Math.atan2(this.vy - b * this.r, v) + ar * sg, seuil = 0.05 + 0.25 * ar;
      contre = Math.sign(exces) * Math.max(0, Math.abs(exces) - seuil) * 1.5; cible += contre - 0.4 * (this.r - v * kap); // et la voiture ne doit pas pivoter plus vite que la route ne tourne
    }
    cible = clamp(cible, -0.6, 0.6);
    // Des bras, pas un robot : le volant accélère, tourne et s'arrête progressivement ; il va plus vite pour rattraper une glisse
    const w = contre ? 17 : 11, vm = contre ? 2.2 : 1.1; this.dvol = clamp(this.dvol + (w * w * (cible - this.delta) - 2 * w * this.dvol) * DT, -vm, vm); this.delta += this.dvol * DT;

    // Pédales : suivre le profil de vitesse prévu en anticipant sa pente, sans à-coups
    const s1 = this.s + 0.12 * v + 0.5, dv = 3 + 0.25 * v, V1 = lire(this.pV, s1), V2 = lire(this.pV, s1 + dv);
    let a = clamp((V2 * V2 - V1 * V1) / (2 * dv), -0.9 * prise, 3) + 1.6 * (V1 - this.vx);
    const vk = Math.sqrt((0.95 * prise) / Math.max(Math.abs(kv), 1e-5)); // la voiture élargit : on lève le pied, on ne saute pas sur le frein
    if (vk < v) a = Math.min(a, Math.max((vk - v) / 0.6, -0.35 * prise));
    const elargit = -Math.sign(kv) * (this.d - lire(this.pD, this.s)); // en sortie, on ne remet les gaz que si la voiture tient sa ligne
    if (a > 0 && appui > 0.25 && elargit > 0.3) a *= clamp(1 - (elargit - 0.3) / 0.7, 0, 1);
    a = Math.max(a, -0.92 * prise * Math.max(0.25, Math.sqrt(1 - Math.min(1, appui * appui)))); // on relâche le frein à mesure qu'on braque
    for (const o of this._sg ?? []) { // distance avec la voiture juste devant
      const O = o.car, g = O.s - this.s; if (g < 0.5 || g > 60) continue;
      const place = (f.larg + O.f.larg) / 2, passe = Math.abs(O.d - lire(this.pD, O.s)) > place + 0.25;
      if (passe && Math.abs(O.d - this.d) > place + 0.1) continue;
      if (passe && v < 4 && O.vx < 1 && Math.abs(O.d - lire(this.pD, O.s - (f.long + O.f.long) / 2)) > place) continue; // au pas, on déboîte d'une voiture arrêtée au lieu de rester derrière
      const gap = Math.max(g - (f.long + O.f.long) / 2, 0.3), ec = v - O.vx, des = 2.2 + 0.3 * v + Math.max(0, (v * ec) / 7);
      a = Math.min(a, 3 * (1 - (des / gap) ** 2));
    }
    this.aVoulu += (a - this.aVoulu) * 0.12; // le pied a un peu d'inertie : pas de tremblement sur les pédales
  }

  /** Le pilote choisit son rapport : il rétrograde en freinant, ne monte pas juste avant un virage et ne change pas en plein appui. */
  changerRapport(R, v, appui) {
    const b = this.f.boite, freine = this.gaz === 0 && v > 3; this.appel += ((freine ? Math.max(this.appel, PASSAGE.retro) : this.gaz * M.ALLURES[this.allure(R)].gaz) - this.appel) * DT * 1.2;
    const dem = freine ? Math.max(this.appel, PASSAGE.retro) : this.appel; let n = 0; this.coupe = Math.max(0, this.coupe - DT);
    if (!b.variateur && !this.coupe && !this.air && R.t - this.tRapport > PASSAGE.repos) {
      const k = choisir(b, this.k, v, dem), rupteur = v / b.vitesses[this.k] > 0.985, monte = k > this.k;
      if (k !== this.k && (rupteur || (appui < PASSAGE.appui && !(monte && (freine || this.lire(this.pV, this.s + PASSAGE.avance * v) < 0.96 * v))))) { this.k = k; this.tRapport = R.t; this.coupe = dureePassage(b, this.e.dmg.transmission, this.e.avarie && M.PANNES[this.e.avarie.k].id === 'boite'); this.nbRapports++; n = 1; }
    }
    const u = Math.min(1, regime(b, this.k, v, this.coupe ? 0 : this.gaz) * (1 + 0.3 * this.patine)); this.regime += (u - this.regime) * Math.min(1, DT / (b.variateur ? 0.25 : 0.05)); return n;
  }

  // ---- Dynamique du véhicule ----
  /** Hauteur du sol sous la voiture, moyenne des deux essieux. */
  sol(R, hors) {
    const { route } = R, f = this.f, i = this.i, u = clamp(this.s / STEP - i, 0, 1), Y = route.Y, a0 = Y[Math.max(0, i - 1)], a1 = Y[i], a2 = Y[i + 1], a3 = Y[Math.min(route.N - 1, i + 2)];
    const sol = a1 + 0.5 * u * (a2 - a0 + u * (2 * a0 - 5 * a1 + 4 * a2 - a3 + u * (3 * (a1 - a2) + a3 - a0)));
    const g0 = dangerEn(route, i), relief = g0 ? (reliefDanger(g0, this.s - g0.s + f.a, this.d) + reliefDanger(g0, this.s - g0.s + f.a - f.L, this.d)) / 2 : 0, lisse = route.RB[i] + (hors ? 0.3 : 0);
    return sol + relief + lisse * (0.055 * noise1(this.s / 3.1, 7) + 0.1 * noise1(this.s / 9.5, 8));
  }

  /** Voiture de travers ou au bord : on se remet dans le sens de la marche en avançant et reculant au pas, volant braqué. */
  manoeuvrer(R) {
    const { route } = R, f = this.f, m = this.man, th = route.TH[this.i], hw = route.HW[this.i], si = route.SF[this.i], pr = this.e.pr; m.t += DT;
    let ec = this.psi - th; ec -= Math.round(ec / (2 * Math.PI)) * 2 * Math.PI;
    // De côté, on vise le milieu du chemin
    const but = clamp(-this.d * 0.18, -0.5, 0.5), e = ec - but, tourne = Math.abs(e) > 0.12 ? -Math.sign(e) * m.sens * Math.min(0.55, Math.abs(e) * 1.5) : 0;
    this.delta += clamp(tourne - this.delta, -1.1 * DT, 1.1 * DT);
    const mu = M.adherence(f, this.e, si, pr, this.c) * (f.mot === 4 ? 0.95 : 0.6) * (this.aide > R.t ? 1.4 : 1), force = mu - M.roulement(this.e, si, pr, this.c.hum, 0.3) * (this.aide > R.t ? 0.5 : 1) - m.sens * route.GR[this.i] * Math.cos(ec);
    const gene = R.cars.some((o) => { if (o === this || o.etat === 'attente' || o.etat === 'fini') return false; const dx = o.x - this.x, dz = o.z - this.z, l = (dx * Math.cos(this.psi) + dz * Math.sin(this.psi)) * m.sens; return l > 0 && l < f.long + 2 && Math.abs(dz * Math.cos(this.psi) - dx * Math.sin(this.psi)) < 2.2; });
    const veut = gene ? 0 : m.sens * 2.2, dv = clamp(veut - this.vx, -2 * DT, 2 * DT); if (force > 0.01 || Math.abs(this.vx + dv) < Math.abs(this.vx)) this.vx += dv; else this.vx *= 1 - DT;
    this.r = (this.vx * Math.tan(this.delta)) / f.L; this.vy = this.Ya = this.Yr = this.dvol = 0; this.ax = this.ay = this.glisse = this.aVoulu = 0; this.gaz = Math.abs(this.vx) < 2 ? 0.35 : 0.15; this.frein = 0; this.k = 0; this.coupe = 0; this.regime = regime(f.boite, 0, this.vx, this.gaz);
    this.psi += this.r * DT; this.x += this.vx * Math.cos(this.psi) * DT; this.z += this.vx * Math.sin(this.psi) * DT; m.l += Math.abs(this.vx) * DT;
    this.hg = this.y = this.sol(R, false); this.vyh = 0; this.comp = 0.103; this.tBloque = 0;
    // Bout de course : assez reculé, ou plus de place dans ce sens
    const versBord = Math.sign(this.d) === Math.sign(Math.sin(ec) * m.sens) && Math.abs(this.d) > hw + 1.2, vite = Math.abs(this.vx) > 0.3;
    if (Math.abs(this.d) < hw + 0.6 && (m.sens > 0 ? Math.abs(ec) < 0.65 : Math.abs(ec) < 0.35 && m.l > 2.5)) { this.man = null; this.vx = Math.max(0, this.vx); this.tPlan = 0; this.pH = 0; this.tr = null; this.sauve = 0; this.tTravers = 0; return; }
    if (m.l > 6 || (versBord && m.l > 0.5) || (!vite && m.t - (m.t0 ?? 0) > 3 && !gene)) { m.sens = -m.sens; m.l = 0; m.t0 = m.t; }
    if (m.t > 45) { this.man = null; this.vx = 0; this.stop = { s: this.s, genre: 'enlise' }; this.commencerArret(R); }
  }
  physique(R) {
    const { route } = R, f = this.f, e = this.e, i = this.i, u = clamp(this.s / STEP - i, 0, 1), al = this.allure(R), pr = e.pr, c = this.c, m = M.masse(f, e);
    const si = route.SF[i], hw = route.HW[i]; let ro = rugosite(route, i, this.d, c);
    const hors = Math.abs(this.d) - f.larg * 0.3 - hw, aire = this.aire(R);
    if (hors > 0) ro = Math.min(1.2, ro + (aire ? 0 : 0.3));
    const hg = this.sol(R, hors > 0 && !aire);
    if (this.hg === null) { this.hg = hg; this.y = hg; this.vyh = 0; }
    const vg = (hg - this.hg) / DT; this.hg = hg;
    let comp = hg - this.y + 0.103; const debat = 0.33 * f.travel;
    let N = comp > 0 ? 95 * comp + 7.5 * (vg - this.vyh) : 0;
    if (comp > debat) { N += 900 * (comp - debat); this.pic = Math.max(this.pic || 0, comp - debat); }
    else if (this.pic) { this.choc(R, clamp(this.pic * 9, 0, 1) ** 2 * 0.05, 'reception'); this.pic = 0; }
    N = clamp(N, 0, 75); this.vyh += (N - G) * DT; this.y += this.vyh * DT; this.comp = comp;
    this.air = comp <= 0 ? this.air + DT : 0;
    const Fz = N * m;

    let mu = M.adherence(f, e, si, pr, c); if (hors > 0 && !aire) mu *= 0.82;
    let rr = M.roulement(e, si, pr, c.hum, ro) + eauGue(route, i, c); if (hors > 0 && !aire) rr += 0.03 + 0.05 * Math.min(hors, 4);
    if (this.aide > R.t) { rr *= 0.5; mu *= f.mot === 2 ? 1.7 : 1.3; }
    const vx = this.vx, av = Math.abs(vx), Pm = M.puissance(f, e, c), air = M.trainee(f, vx, M.ventFace(c, this.psi)), res = rr * Fz;
    const gr = route.GR[i], ecart = this.psi - route.TH[i], pente = -m * G * gr * Math.cos(ecart);
    // Répartition de charge
    const b = f.L - f.a, tr = ((m * this.ax - pente) * f.h) / f.L; // en montée aussi, le poids passe sur l'arrière
    const Nf = Math.max(0, (Fz * b) / f.L - tr), Nr = Math.max(0, (Fz * f.a) / f.L + tr);
    // Gaz / frein : le pilote garde de l'adhérence pour tourner
    const lat = Math.min(1, Math.abs(this.ay) / (mu * G)), dispo = Math.sqrt(Math.max(0.12, 1 - lat * lat)) * (this.glisse > 0.3 ? 0.35 : 1); // en grande glisse, un pied léger rend son adhérence à l'arrière
   
    let F = m * this.aVoulu + (av > 0.3 ? rr * m * G + air : 0) - pente, Ff = 0, Fr = 0, load = 0;
    if (F > 0) {
      const lim = Pm * M.ALLURES[this.aide > R.t ? 4 : al].gaz * poussee(f.boite, this.k, vx); this.gaz = clamp(F / Math.max(lim, 1), 0, 1); F = Math.min(F, lim);
      if (e.fuel <= 0 || this.coupe > 0) F = 0;
      if (f.mot === 4) { Ff = Math.min(F * 0.48, mu * Nf * 0.93 * dispo); Fr = Math.min(F * 0.52, mu * Nr * 0.9 * dispo); } else Fr = Math.min(F, mu * Nr * 0.92 * dispo);
      load = clamp(((Ff + Fr) * Math.max(vx, 5)) / Pm, 0, 1); this.patine = F > 0 ? 1 - (Ff + Fr) / F : 0; this.frein = 0;
    } else { const q = Math.max(F, -mu * Fz * 0.92); const partAv = clamp(Nf / (Nf + Nr + 1) + 0.08, 0.45, 0.75), mot = this.coupe > 0 ? 0 : Math.min(-q, retenue(f, this.k, vx)), fr = q + mot; // le moteur retient d'abord, par les roues motrices ; les freins font le reste
      Ff = Math.max(fr * partAv - (f.mot === 4 ? 0.48 * mot : 0), -mu * Nf * 0.93 * dispo); Fr = Math.max(fr * (1 - partAv) - (f.mot === 4 ? 0.52 : 1) * mot, -mu * Nr * 0.8 * dispo); if (vx < 0.4) Ff = Fr = 0; this.gaz = this.patine = 0; this.frein = clamp((-fr / m - 0.1) / 4.5, 0, 1); }
    const passages = this.changerRapport(R, vx, lat);

    let Fx, Fy = 0, u1 = 0;
    if (vx > 3.5) {
      const af = Math.atan2(this.vy + f.a * this.r, vx) - this.delta, ar = Math.atan2(this.vy - b * this.r, vx);
      const [kf, kr] = M.TRAIN[si], pneu = (al_, n, fx) => { const y = mu * n; if (y <= 0) return 0; const q = fx / y; return -y * Math.sqrt(Math.max(0.12, 1 - q * q)) * M.courbePneu(si, c.hum, al_); };
      this.qf += (Math.min(0.75, Math.abs(Ff) / (mu * Nf + 1)) - this.qf) * 0.03; this.qr += (Math.min(0.75, Math.abs(Fr) / (mu * Nr + 1)) - this.qr) * 0.03;
      const lx = Math.min(1, (av * DT) / 0.7); this.Ya += (pneu(af * kf, Nf, Ff) - this.Ya) * lx; this.Yr += (pneu(ar * kr, Nr * 1.05, Fr) - this.Yr) * lx; // un pneu met environ un demi-tour de roue à prendre son appui
      const Yf = this.Ya, Yr = this.Yr, cd = Math.cos(this.delta), sd = Math.sin(this.delta);
      Fx = Ff * cd - Yf * sd + Fr; Fy = Yf * cd + Ff * sd + Yr;
      const Iz = m * 2;
      this.r += ((f.a * (Yf * cd + Ff * sd) - b * Yr) / Iz) * DT; this.r *= 1 - 0.25 * DT;
      this.vy += (Fy / m - vx * this.r) * DT;
      this.glisse = Math.abs(ar); u1 = Fz > 0 ? Math.hypot(Fx, Fy) / (mu * Fz + 1) : 0;
    } else { Fx = Ff + Fr; this.r = (vx * Math.tan(this.delta)) / f.L; this.vy = this.r * b * 0.5; this.glisse = 0; }
    const ax = (Fx - (av > 0.05 ? Math.sign(vx) * res + air : 0) + pente) / m;
    this.ax += (ax - this.ax) * 0.25; this.ay = Fy / m;
    this.vx += (ax + (vx > 3.5 ? this.vy * this.r : 0)) * DT;
    if (this.vx < 0 || (this.vx < 0.5 && this.aVoulu < 0)) this.vx = 0;
    this.psi += this.r * DT;
    const cp = Math.cos(this.psi), sp = Math.sin(this.psi);
    this.x += (this.vx * cp - this.vy * sp) * DT; this.z += (this.vx * sp + this.vy * cp) * DT;
    this.u += (Math.min(u1, 1) - this.u) * 0.1;
    M.user(f, e, al, pr, si, ro, c, this.vx, this.u, load, DT, this.regime, passages);
    const dCrev = M.risqueCrevaison(e, al, pr, si, ro, this.vx) * this.vx * DT; this.cumCrev += dCrev; if (!e.creve) this.attendu.crevaison += dCrev;
    this.poussiere = clamp(({ 0: 0.7, 1: 1, 2: 0.35, 3: 0.9, 4: 0.55, 5: 0.04 })[si] * (1 - c.hum * 1.2), 0, 1) * clamp(this.vx / 18, 0, 1);
    if (this.vx > this.vmaxVue) this.vmaxVue = this.vx;
  }

  aire(R) { for (const b of R.route.bivouacs) if (Math.abs(b.s - this.s) < 260) return true; return false; }

  choc(R, q, genre) {
    if (q < 0.001) return;
    const D = this.e.dmg, k = q / this.f.chocs;
    D.suspension = Math.min(1, D.suspension + k); D.chassis = Math.min(1, D.chassis + k * (genre === 'reception' ? 0.5 : 1)); D.refroid = Math.min(1, D.refroid + k * 0.35);
    this.gros = (this.gros || 0) * Math.exp(-(R.t - (this.tChoc || 0)) / 8) + k; this.tChoc = R.t;
    if (this.gros > 0.06 && R.t > (this.tGros || 0)) { this.tGros = R.t + 60; this.gros = 0; this.noter(R, genre === 'sortie' ? 'sort du chemin et tape le talus' : genre === 'contact' ? 'est touché dans un contact' : 'encaisse un gros choc', 'incident'); }
    
  }

  // ---- Position sur le parcours, limites du chemin, incidents ----
  suivre(R) {
    const { route } = R, { X, Z, TH, HW, N } = route;
    let i = this.i, a = 0;
    for (let k = 0; k < 4; k++) {
      a = (this.x - X[i]) * Math.cos(TH[i]) + (this.z - Z[i]) * Math.sin(TH[i]);
      if (a < 0 && i > 0) { i--; continue; }
      const q = (X[i + 1] - this.x) * Math.cos(TH[i + 1]) + (Z[i + 1] - this.z) * Math.sin(TH[i + 1]);
      if (q <= 0 && i < N - 2) { i++; continue; }
      a = a / (a + q || 1); break; // projection continue, y compris loin de l'axe en virage
    }
    const u = clamp(a, 0, 1), th = TH[i] + (TH[i + 1] - TH[i]) * u, cx = X[i] + (X[i + 1] - X[i]) * u, cz = Z[i] + (Z[i + 1] - Z[i]) * u;
    this.i = i; this.s = (i + u) * STEP;
    const nx = -Math.sin(th), nz = Math.cos(th); this.d = (this.x - cx) * nx + (this.z - cz) * nz;
    // Talus, fossés et arbres bordent le chemin
    const lim = HW[i] + (this.aire(R) ? 13 : 2.6);
    if (Math.abs(this.d) > lim) {
      const sg = Math.sign(this.d), ex = Math.abs(this.d) - lim; this.x -= nx * sg * ex; this.z -= nz * sg * ex; this.d = sg * lim;
      const cp = Math.cos(this.psi), sp = Math.sin(this.psi), wx = this.vx * cp - this.vy * sp, wz = this.vx * sp + this.vy * cp, vn = (wx * nx + wz * nz) * sg;
      if (vn > 0) {
        const j = vn * 1.25, tx = wx * 0.985 - nx * sg * j, tz = wz * 0.985 - nz * sg * j;
        this.vx = Math.max(0, tx * cp + tz * sp); this.vy = -tx * sp + tz * cp; this.r *= 0.6;
        if (vn > 1.2) { this.choc(R, TALUS.degats * (vn - 1) ** TALUS.exposant, 'sortie'); this.nbSorties++; this.cumCrev += (vn / TALUS.crevaison) ** 2; this.attendu.crevaison += (vn / TALUS.crevaison) ** 2; this.vx *= 0.82; }
      }
    }
    // Tête-à-queue ou travers prolongé
    let ec = this.psi - th; ec -= Math.round(ec / (2 * Math.PI)) * 2 * Math.PI;
    if (this.man) return;
    if (Math.abs(ec) > 1.1) { this.tTravers += DT; this.aVoulu = -3; if (this.tTravers > 1 && this.vx < 1) { this.man = { sens: -1, s: this.s, l: 0, t: 0 }; this.vx = 0; this.tTravers = 0; this.nbTetes++; this.noter(R, 'part en tête-à-queue et doit manœuvrer', 'incident'); } if (Math.abs(ec) > 1.45) this.vx = Math.max(0, this.vx - 6 * DT); }
    else this.tTravers = 0;

    if (this.stop) {
      const r = this.stop.s - this.s;
      if ((r < 6 && this.vx < 1.2) || (r < -4 && this.vx < 2) || r < -60) { this.vx = 0; this.commencerArret(R); return; }
    }
    if (this.vx < 0.8 && this.etat === 'course' && !(this.bloque && this.bloque.etat === 'course' && Math.abs(this.bloque.s - this.s) < 15 && (this.tFile = (this.tFile || 0) + DT) < 60)) {
      this.tBloque += DT;
      if (this.tBloque > 5) { this.tBloque = 0; if (this.e.fuel <= 0) { this.stop = { s: this.s, genre: 'panne' }; this.commencerArret(R); } else { this.man = { sens: -1, s: this.s, l: 0, t: 0 }; if (this.stop && this.stop.s < this.s) this.stop = null; } return; }
    } else if (this.vx > 2) this.tBloque = this.tFile = 0;

    // Côte trop raide pour la motricité : la voiture rampe. L'équipage sort les plaques et pousse
    if (this.vx < 2.5 && this.aVoulu > 1 && !this.stop && R.t > this.aide && !(this.bloque && Math.abs(this.bloque.s - this.s) < 20)) { if ((this.tRampe += DT) > 12) { this.tRampe = 0; this.stop = { s: this.s, genre: 'enlise', cote: true }; this.commencerArret(R); return; } } else if (this.vx > 4) this.tRampe = 0;

    if (this.cumCrev > this.prochCrev && !this.e.creve) { this.cumCrev = 0; this.prochCrev = -Math.log(1 - this.rand()); this.e.creve = 1; this.noter(R, 'crève !', 'incident'); }
    const km = Math.floor(this.s / 1000); while (this.chrono.length <= km) { this.chrono.push(R.t - this.tDepart); if (this.c.hum > 0.35) this.kmMouilles++; }
    const k = this.secteur(R); if (k > this.passages.length) { this.passages.push(R.t - this.tDepart); R.passage?.(this, k); }
    if (this.s >= route.total - 12) { this.etat = 'fini'; this.tFin = R.t - this.tDepart; this.passages.push(this.tFin); this.vx = 0; this.noter(R, 'franchit la ligne d’arrivée !', 'arrivee'); }
  }
}

/** Contacts entre voitures : trois cercles par voiture, impulsion et dégâts proportionnels à l'impact. */
export function collisions(R, cars) {
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b];
    if (HORS_COURSE[A.etat] || HORS_COURSE[B.etat] || Math.abs(A.s - B.s) > 6 || A.op?.aire || B.op?.aire) continue;
    const ra = A.f.larg / 2, rb = B.f.larg / 2, ca = Math.cos(A.psi), sa = Math.sin(A.psi), cb = Math.cos(B.psi), sb = Math.sin(B.psi);
    let pen = 0, nx = 0, nz = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const la = i * (A.f.long / 2 - ra), lb = j * (B.f.long / 2 - rb), dx = B.x + cb * lb - A.x - ca * la, dz = B.z + sb * lb - A.z - sa * la, q = Math.hypot(dx, dz) || 1e-3, p = ra + rb - q;
      if (p > pen) { pen = p; nx = dx / q; nz = dz / q; }
    }
    if (pen <= 0) continue;
    const fixeA = A.etat === 'arret', fixeB = B.etat === 'arret', ma = fixeA ? 1e9 : A.f.masse, mb = fixeB ? 1e9 : B.f.masse, wa = mb / (ma + mb), wb = 1 - wa;
    A.x -= nx * pen * wa; A.z -= nz * pen * wa; B.x += nx * pen * wb; B.z += nz * pen * wb;
    const va = [A.vx * ca - A.vy * sa, A.vx * sa + A.vy * ca], vb = [B.vx * cb - B.vy * sb, B.vx * sb + B.vy * cb];
    const vr = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * nz; if (vr <= 0) continue;
    const imp = 1.2 * vr; va[0] -= nx * imp * wa; va[1] -= nz * imp * wa; vb[0] += nx * imp * wb; vb[1] += nz * imp * wb;
    if (!fixeA) { A.vx = Math.max(0, va[0] * ca + va[1] * sa); A.vy = -va[0] * sa + va[1] * ca; }
    if (!fixeB) { B.vx = Math.max(0, vb[0] * cb + vb[1] * sb); B.vy = -vb[0] * sb + vb[1] * cb; }
    if (vr > 0.8) { const q = 0.004 * vr ** 1.5; A.choc(R, q, 'contact'); B.choc(R, q, 'contact'); R.nbContacts = (R.nbContacts || 0) + 1; }
  }
}
export { DT };
