// Déroulé d'une course : inscriptions, départs, simulation en temps réel, classement, événements.
import { Recit } from './recit.js';
import { buildRoute, racingLine, empreinte, LIGNE_DEPART } from '../shared/route.js';
import { rng, clamp } from '../shared/rng.js';
import { Car, collisions, DT } from '../shared/car.js';
import { equipeBot, animer, NOMS_BOTS, COULEURS } from '../shared/bots.js';
import { MARCHE_ARRIERE } from '../shared/boite.js';
import { fiche, nettoyerSetup, coutSetup, BUDGET } from '../shared/catalog.js';
import { nettoyerPlan, PANNES } from '../shared/model.js';
import { meteo, temps } from '../shared/weather.js';
import { REPONSES } from '../shared/dilemmes.js';
import { estimer } from '../shared/estimate.js';
import { COURSE, DEPARTS, RETOUR, VISIBLE, SUIVI } from '../shared/regles.js';

const seuils = (L, v) => L.reduce((a, x) => a + (v >= x ? 1 : 0), 0);
/** État visible, sur deux bits chacun : fumée et tôle. Une avarie de moteur ou de refroidissement fume toujours un peu. */
const fumee = (e) => Math.max(seuils(VISIBLE.fumee, Math.max(e.dmg.moteur, e.dmg.refroid)), e.avarie && ['moteur', 'refroid'].includes(PANNES[e.avarie.k].organe) ? 1 : 0), tole = (e) => seuils(VISIBLE.tole, e.dmg.chassis);
const ETATS = { attente: 0, course: 1, arret: 2, fini: 3 };

export class Race {
  constructor({ seed, longueurKm, onEvent, onPhase, onQuestion }) {
    this.seed = seed; this.onQuestion = onQuestion; this.photos = new Map(); this.onEvent = onEvent; this.onPhase = onPhase;
    this.route = racingLine(buildRoute(seed, longueurKm)); this.empreinte = empreinte(this.route);
    this.phase = 'inscription'; this.departPrevu = null; this.heureDepart = 12; this.t = 0; this.vitesse = 1; this.dette = 0;
    this.inscrits = new Map(); this.cars = []; this.fil = []; this.ordre = new Map(); this.k = 0; this.recit = new Recit();
  }

  // ---- Inscriptions ----
  inscrire(joueur, { setup, plan, couleur, equipe }) {
    if (this.phase !== 'inscription') return 'Les inscriptions sont closes pour cette course.';
    const s = nettoyerSetup(setup), c = coutSetup(s);
    if (c > BUDGET) return `Budget dépassé de ${c - BUDGET} k€.`;
    this.inscrits.set(joueur, { setup: s, plan: nettoyerPlan(this.route, plan), couleur: /^#[0-9a-f]{6}$/i.test(couleur) ? couleur : COULEURS[this.inscrits.size % COULEURS.length], equipe: String(equipe || joueur).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24) || joueur });
    return null;
  }
  desinscrire(j) { if (this.phase === 'inscription') this.inscrits.delete(j); }

  lancer(heure) {
    if (this.phase !== 'inscription') return;
    const rand = rng(this.seed + 404), liste = [];
    for (const [j, x] of this.inscrits) liste.push({ joueur: j, nom: x.equipe, couleur: x.couleur, setup: x.setup, plan: x.plan, f: fiche(x.setup) });
    const prises = new Set(liste.map((l) => l.couleur.toLowerCase())), libres = COULEURS.filter((c) => !prises.has(c)), noms = [...NOMS_BOTS].sort(() => rand() - 0.5);
    for (let i = 0; i < COURSE.bots; i++) liste.push({ joueur: null, nom: noms[i], couleur: libres[i % libres.length], ...equipeBot(this.route, i, rand, { heureDepart: heure }) });
    for (let i = liste.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [liste[i], liste[j]] = [liste[j], liste[i]]; }
    const rang = Object.keys(DEPARTS); liste.sort((a, b) => rang.indexOf(a.plan.depart) - rang.indexOf(b.plan.depart)); // à souhait égal, le tirage au sort décide
    this.heureDepart = heure; this.t = 0; const file = Math.min(9, (LIGNE_DEPART - 10) / liste.length); // m entre deux voitures dans la file
    this.cars = liste.map((l, i) => { const c = new Car({ id: i, numero: 201 + i, ...l, rand: rng(this.seed * 131 + i) }); c.tDepart = 10 + i * COURSE.ecartDepart; c.ligne = LIGNE_DEPART; c.ecartFile = file; c.placer(this, LIGNE_DEPART - i * file, 0); if (c.joueur) c.prevu = estimer(this.route, c.f, c.setup, c.plan, { heureDepart: heure }); return c; });
    this.phase = 'course'; this.departReel = Date.now();
    this.evt(null, 'La course est lancée !', 'course'); this.onPhase?.();
  }

  // ---- Simulation ----
  get heureActuelle() { return this.heureDepart + this.t / 3600; }
  avancer(dtReel) {
    if (this.phase !== 'course') return;
    this.dette = Math.min(this.dette + dtReel * this.vitesse, 600);
    const fin = performance.now() + 18;
    while (this.dette >= DT) {
      for (const c of this.cars) c.step(this);
      collisions(this, this.cars);
      this.t += DT; this.dette -= DT;
      if (++this.k % 25 === 0) this.surveiller();
      if (this.k % 50 === 0 && performance.now() > fin) break;
    }
    if (this.vitesse > 1) this.dette = Math.min(this.dette, 2);
    if (this.cars.every((c) => c.etat === 'fini')) { this.recit.tour = 0; this.recit.suivre(this); this.phase = 'fin'; this.finReelle = Date.now(); const g = this.classement()[0].car; this.evt(g, 'remporte la course !', 'arrivee'); this.onPhase?.(); }
  }
  /** Météo sur la tête de course, annoncée à tous quand elle change vraiment. */
  annoncerMeteo() {
    if (this.t < (this.tMeteo ?? 0)) return; this.tMeteo = this.t + 60; const c = this.cars.reduce((a, x) => (x.etat !== 'fini' && (!a || x.s > a.s) ? x : a), null); if (!c) return;
    const T = temps(meteo(this.route, c.s, this.heureActuelle)); if (T.gene && T.id !== this.ciel) { this.evt(null, `Météo : ${T.nom.toLowerCase()} sur la tête de course, km ${Math.round(c.s / 1000)}`, 'meteo'); this.tMeteo = this.t + 1800; } this.ciel = T.id;
  }
  surveiller() {
    const C = this.cars; this.annoncerMeteo(); animer(this); this.recit.suivre(this);
    for (let a = 0; a < C.length; a++) for (let b = a + 1; b < C.length; b++) {
      const A = C[a], B = C[b], d = A.s - B.s; if (Math.abs(d) < 7 || A.etat === 'attente' || B.etat === 'attente') continue;
      const key = a * 64 + b, s = Math.sign(d), p = this.ordre.get(key); this.ordre.set(key, s);
      if (p && p !== s && A.etat === 'course' && B.etat === 'course' && A.vx > 5 && B.vx > 5) { const [x, y] = s > 0 ? [A, B] : [B, A]; x.nbDoubles++; this.evt(x, `double ${y.nom}`, 'double', y.id); }
    }
  }
  emit(car, txt, type) { this.evt(car, txt, type); }
  passage(car, k) {
    const r = 1 + this.cars.filter((o) => o !== car && o.passages[k - 1] < car.passages[k - 1]).length;
    if (r === 1 && this.cars.filter((o) => o.passages.length >= k).length > 1) this.evt(car, `signe le meilleur temps cumulé au point de passage ${k}`, 'temps');
  }
  evt(car, txt, type, autre) {
    const e = { t: Math.round(this.t), quand: Date.now(), id: car?.id ?? null, qui: car?.nom ?? null, txt, type, autre, km: car ? Math.round(car.s / 1000) : null };
    this.fil.push(e); if (this.fil.length > 200) this.fil.shift(); this.recit.evenement(this, e); this.onEvent?.(e);
  }

  /** Temps de course d'une voiture quand elle est passée au point s. */
  passeA(c, s) {
    const k = Math.floor(s / 1000), t0 = c.chrono[k] ?? 0, s1 = Math.min((k + 1) * 1000, c.s), t1 = c.chrono[k + 1] ?? c.tFin ?? this.t - c.tDepart;
    return t0 + (t1 - t0) * Math.min(1, (s - k * 1000) / Math.max(1, s1 - k * 1000));
  }
  /** Ordre réel sur la piste, et temps qui sépare chaque voiture de celle qui la précède au même endroit, sans tenir compte des heures de départ. */
  piste() {
    const heure = (c) => c.tFin + c.tDepart, L = [...this.cars].sort((a, b) => (a.tFin !== null && b.tFin !== null ? heure(a) - heure(b) : b.s - a.s || a.tDepart - b.tDepart));
    return new Map(L.map((c, i) => { const p = L[i - 1]; return [c.id, { rang: i, delta: !p ? 0 : c.etat === 'attente' ? null : (c.tFin !== null ? heure(c) : this.t) - p.tDepart - this.passeA(p, c.s) }]; }));
  }

  /** Classement au temps : chacun est comparé au passage de la voiture la plus avancée au même endroit. */
  classement() {
    const partis = this.cars.filter((c) => c.etat !== 'attente'), ref = partis.reduce((a, c) => (!a || c.s > a.s ? c : a), null);
    const rows = this.cars.map((c) => {
      if (c.etat === 'attente') return { car: c, d: 1e7 + c.tDepart };
      if (c.tFin !== null) { const g = ref.tFin ?? ref.chrono.at(-1); return { car: c, d: c.tFin - g }; }
      return { car: c, d: c === ref ? 0 : this.t - c.tDepart - this.passeA(ref, c.s) };
    }).sort((a, b) => a.d - b.d);
    const d0 = rows[0]?.d ?? 0; rows.forEach((r) => (r.ecart = r.d > 9e6 ? null : r.d - d0));
    return rows;
  }

  // ---- Messages ----
  meta() {
    return {
      seed: this.seed, empreinte: this.empreinte, longueurKm: this.route.longueurKm, phase: this.phase, departPrevu: this.departPrevu, heureDepart: this.heureDepart, vitesse: this.vitesse,
      inscrits: [...this.inscrits].map(([j, x]) => ({ joueur: j, equipe: x.equipe, couleur: x.couleur })),
      cars: this.cars.map((c) => ({ id: c.id, nom: c.nom, joueur: c.joueur, couleur: c.couleur, numero: c.numero, type: c.f.type, larg: c.f.larg, tDepart: c.tDepart, modele: c.f.v.nom })),
    };
  }
  live() {
    const P = this.piste(), dixieme = (x) => (x === null ? null : Math.round(x * 10) / 10);
    return { t: 'live', T: Math.round(this.t), v: this.vitesse, cl: this.classement().map(({ car: c, ecart }) => ({ id: c.id, e: dixieme(ecart), pr: P.get(c.id).rang, pd: dixieme(P.get(c.id).delta), s: Math.round(c.s), et: ETATS[c.etat], op: c.op?.genre, reste: c.op ? Math.round(c.finOp - this.t) : 0, pn: c.e.pneu, cr: c.e.creve, fu: fumee(c.e), to: tole(c.e), fin: c.tFin, arr: Math.round(c.tArret), dbl: c.nbDoubles, vm: Math.round(c.vmaxVue * 3.6) })) };
  }
  /** Ce que chacun a pu voir depuis le départ : temps de passage réguliers et arrêts de toutes les équipes. */
  suivi() { return { t: 'suivi', pas: SUIVI.pas, cars: this.cars.map((c) => ({ id: c.id, c: c.chrono.filter((_, k) => k % SUIVI.pas === 0).map(Math.round), h: c.haltes })), faits: this.recit.faits }; }
  /** Change seulement quand le suivi a quelque chose de nouveau à montrer. */
  cleSuivi() { return `${this.seed} ${this.cars.reduce((a, c) => a + Math.floor((c.chrono.length - 1) / SUIVI.pas) + 1000 * c.haltes.length, 0)} ${this.recit.faits.length}`; }
  /** Résultat à garder quand une autre course la remplace. */
  resultat() { return this.phase !== 'fin' ? null : { depart: this.route.depart, arrivee: this.route.arrivee, classement: this.classement().map(({ car: c }, k) => ({ place: k + 1, nom: c.nom, joueur: c.joueur, fin: Math.round(c.tFin) })).filter((x) => x.place <= 3 || x.joueur) }; }
  detail(joueur) {
    const c = this.cars.find((x) => x.joueur === joueur); if (!c) return null;
    return { t: 'moi', id: c.id, e: { ...c.e, avarie: c.e.avarie && { k: c.e.avarie.k, avis: c.e.avarie.avis } }, dilemmes: c.dilemmes, effet: c.effet, etat: c.etat, op: c.op && { genre: c.op.genre, nom: c.op.nom, fin: c.finOp, attente: c.op.attente ? c.op.debut + c.op.attente : 0, op: c.op.op }, stop: c.stop && { genre: c.stop.genre, s: c.stop.s }, demande: c.demande ?? null, ordre: c.ordre, al: c.allure(this), c: { ...c.c, temp: Math.round(c.c.temp) }, dens: c.dens || 0, bloque: c.bloque?.id ?? null, passages: c.passages, journal: c.journal.slice(-40), s: c.s, tDepart: c.tDepart };
  }
  ordreJoueur(joueur, o) {
    const c = this.cars.find((x) => x.joueur === joueur); if (!c || c.etat === 'fini') return 'Aucune voiture en course.';
    const k = c.secteur(this);
    if (o.type === 'allure') { if (o.al === null) c.ordre = null; else c.ordre = { al: clamp(Math.round(+o.al) || 0, 0, 4), jusque: o.duree === 'course' ? 99 : k + 1 }; c.tPlan = 0; return null; }
    if (o.type === 'arret' && ['mecanique', 'repos'].includes(o.genre)) { if (c.etat !== 'course' || c.stop) return 'La voiture est déjà à l’arrêt ou s’apprête à s’arrêter.'; c.demande = o.genre; return null; }
    if (o.type === 'choix') { const d = c.dilemme(o.genre); if (!d) return 'Trop tard : la question ne se pose plus.'; if (!REPONSES[o.genre].includes(o.choix)) return 'Choix inconnu.'; c.trancher(this, o.genre, o.choix); return null; }
    if (o.type === 'annuler') { c.demande = null; return null; }
    return 'Ordre inconnu.';
  }
  /** Où en est une équipe, en quelques valeurs : comparé au retour du joueur. */
  photo(c) {
    const cl = this.classement(), rang = cl.findIndex((r) => r.car === c), e = c.e;
    return { T: this.t, rang, ecart: cl[rang].ecart, s: c.s, usure: e.usure, fatigue: e.fatigue, dmg: Math.max(...Object.values(e.dmg)), fuel: e.fuel / c.f.res, etat: c.etat };
  }
  /** À appeler chaque seconde : tant que le joueur regarde, on garde une photo. À son retour, rend le résumé de son absence, ou null. */
  presence(joueur, la) {
    const c = this.cars.find((x) => x.joueur === joueur); if (!c) return null; const p = this.photos.get(joueur);
    if (!la) { if (!p) this.photos.set(joueur, this.photo(c)); return null; }
    if (!p || this.t - p.T < RETOUR.absence) { if (!p || this.t - p.T > 5 || this.phase === 'fin') this.photos.set(joueur, this.photo(c)); return null; }
    const apres = this.photo(c); this.photos.set(joueur, apres); if (p.etat === 'fini') return null;
    const J = c.journal.filter((j) => j.t > p.T && ['incident', 'arret', 'decision', 'arrivee', 'depart'].includes(j.type));
    return { t: 'retour', avant: p, apres, total: J.length, lignes: J.slice(-RETOUR.lignes).map(({ t, s, txt, type }) => ({ t: Math.round(t), km: Math.round(s / 1000), txt, type })) };
  }
  majPlan(joueur, plan) {
    const p = nettoyerPlan(this.route, plan), c = this.cars.find((x) => x.joueur === joueur);
    if (c) { c.plan = p; c.tPlan = 0; } else if (this.inscrits.has(joueur)) this.inscrits.get(joueur).plan = p; else return 'Aucune inscription.';
    return null;
  }

  /** Instantané binaire, OCTETS par voiture : position et cap exacts dans le monde, tels que la physique les calcule. */
  instantane() {
    const n = this.cars.length, b = Buffer.alloc(10 + n * COURSE.octets); let o = 10;
    b.writeUInt8(1, 0); b.writeDoubleLE(this.t, 1); b.writeUInt8(n, 9);
    const u8 = (v) => clamp(Math.round(v), 0, 255), i16 = (v) => clamp(Math.round(v), -32767, 32767), tour = 2 * Math.PI;
    for (const c of this.cars) {
      b.writeUInt8(c.id, o); b.writeUInt8(ETATS[c.etat], o + 1); b.writeUInt8((c.e.creve ? 1 : 0) | (c.cede > this.t ? 2 : 0) | (c.air > 0.08 ? 4 : 0) | (fumee(c.e) << 3) | (tole(c.e) << 5), o + 2);
      b.writeUInt32LE(Math.round(c.s * 1000), o + 3); b.writeInt32LE(Math.round(c.x * 1000), o + 7); b.writeInt32LE(Math.round(c.z * 1000), o + 11); b.writeInt16LE(i16(c.d * 1000), o + 15);
      b.writeInt16LE(i16((c.psi - Math.round(c.psi / tour) * tour) * 10000), o + 17); b.writeInt16LE(i16(c.vx * 100), o + 19); b.writeInt16LE(i16(c.delta * 10000), o + 21); b.writeInt16LE(i16(c.comp * 1000), o + 23);
      b.writeInt16LE(i16(c.ax * 500), o + 25); b.writeInt16LE(i16(c.ay * 500), o + 27);
      b.writeUInt8(u8(c.gaz * 255), o + 29); b.writeUInt8(u8(c.frein * 255), o + 30); b.writeUInt8(u8(c.glisse * 200), o + 31); b.writeUInt8(u8(c.poussiere * 255), o + 32); b.writeUInt8(c.etat === 'course' ? c.cause : 0, o + 33);
      b.writeUInt8(c.etat !== 'course' ? 0 : c.man?.sens < 0 ? MARCHE_ARRIERE : c.k + 1, o + 34); b.writeUInt8(u8(c.regime * 255), o + 35);
      o += COURSE.octets;
    }
    return b;
  }
}
