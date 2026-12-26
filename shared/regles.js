// Règles chiffrées du jeu, réunies ici pour n'exister qu'une fois.
// Le moteur, l'interface et le wiki lisent ces mêmes valeurs : changer un nombre ici le change partout.

export const COURSE = {
  bots: 10,             // équipes gérées par l'ordinateur
  ecartDepart: 45,      // s entre deux départs
  entracte: 12,         // h entre la dernière arrivée et l'ouverture de la course suivante
  longueurKm: 1800,
  heureDepart: '18:00', // si config.json n'en donne pas
  dureeVisee: 24,       // h, ordre de grandeur annoncé aux joueurs
  octets: 36,           // par voiture dans un instantané
  pas: 0.02,            // s entre deux calculs de la physique
  envois: 30,           // instantanés par seconde envoyés aux navigateurs
  alerteMin: 180,       // s qui doivent rester pour répondre : en dessous, prévenir le téléphone ne sert à rien
  vitesses: [1, 5, 20, 60], // accélérations proposées à l'organisateur
};

/** Roues de secours embarquées et trains de pneus en réserve. */
export const RESERVE = { secoursMax: 3, secoursCout: 8, secoursKg: 24, trainCout: 14, trainsMax: 12 }; // k€ et kg par roue, k€ par train

/** Poids de l'essence, en kg par litre : un plein se traîne, un réservoir vide aussi se paie. */
export const KG_LITRE = 0.75;

/** Arrêts au bord du chemin, en secondes. « alea » : part tirée au hasard. */
export const INCIDENTS = {
  crevaison: { nom: 'Crevaison', base: 200 },
  meche: { nom: 'Répare un pneu', base: 800 },
  mecanique: { nom: 'Réparations', base: 300, parDegat: 3750, cible: 0.45 }, // ramène les organes très abîmés à « cible »
  panne: { nom: 'Panne sèche', base: 2700, litres: 80 },
  erreur: { nom: 'Demi-tour', base: 90, alea: 300 },
  enlise: { nom: 'Planté', base: 140, alea: 190 },
  avarie: { nom: 'Répare une avarie', base: 800, cible: 0.25 },
  pression: { nom: 'Change la pression', base: 150 }, // compresseur au bord du chemin ; gratuit pendant tout autre arrêt
  attente: { nom: 'Attend la décrue', base: 2400 }, // l'équipage en profite pour dormir
  repos: { nom: 'Pause', base: 1200 },
  bivouac: { nom: 'Bivouac' },
};
export const VARIATION = { min: 0.85, alea: 0.3 }; // une réparation dure de 85 à 115 % du temps prévu

/** Service au bivouac, en secondes. */
/** postes : voitures servies en même temps à un bivouac ; attente : s d'attente moyenne, mesurée en course, que compte l'estimation. */
export const SERVICE = { postes: 3, attente: 260, base: 240, avarie: 420, essence: 40, litresParSeconde: 1.1, pneus: 260, parDegat: 2150 };
/** Repos : min pour que la fatigue soit divisée par e, et durées choisies par la consigne automatique. */
export const REPOS = { constante: 45, court: 15, normal: 35, long: 50 };

/** Consignes automatiques : valeur de départ et bornes, en %. meteo : crans d'allure en moins par mauvais temps ; pari : pneus choisis pour quel temps. */
export const REGLES_DEFAUT = { pneus: 65, reparer: 45, repos: 60, duel: 'fairplay', urgence: 90, meteo: 0, pari: 'prevision', avarie: 'equipage', poussiere: 'suivre', crue: 'pas', ciel: 'plan', malade: 'continuer' };
/** Crans proposés aux joueurs pour chaque consigne : valeur en %, nom. */
export const CRANS = {
  pneus: [[50, 'Tôt'], [65, 'Normal'], [75, 'Tard'], [90, 'Très tard']],
  reparer: [[30, 'Tôt'], [45, 'Normal'], [60, 'Tard'], [80, 'Très tard']],
  repos: [[45, 'Tôt'], [60, 'Normal'], [75, 'Tard'], [90, 'Très tard']],
  urgence: [[70, 'Tôt'], [80, 'Assez tôt'], [90, 'Normal'], [100, 'Très tard']],
};
export const PARIS = { sec: 'Parier sur le sec', prevision: 'Suivre la prévision', pluie: 'Se préparer à la pluie' };
export const BORNES = { pneus: [20, 100], reparer: [10, 100], repos: [20, 100], urgence: [60, 100] };
/** Secondes à suivre de près avant que la voiture de devant se range. */
export const CEDER = { fairplay: 14, defendre: 100 };

/**
 * Avaries : une pièce lâche sans prévenir. Leur fréquence dépend de la voiture et du chemin (`tauxAvaries`), leur gravité est cachée : l'équipage n'en
 * donne qu'un avis. pente : dégâts par heure d'une avarie moyenne ; etalement et flou : dispersion de la gravité, et de l'avis de l'équipage ;
 * menage : part des dégâts qui reste en roulant doucement ; cout : temps perdu en moyenne, pour l'estimation (part fixe, part de réparation).
 */
export const AVARIES = { frequence: 0.85, pente: 0.17, etalement: 0.85, flou: 0.6, menage: 0.5, avis: [0.6, 1.6], cout: [420, 0.45] };
/** Avis de l'équipage sur une avarie, du moins au plus inquiétant, avec la gravité moyenne qu'il cache. */
export const AVIS = [{ nom: 'sans doute bénin', g: 0.55 }, { nom: 'difficile à dire', g: 1.15 }, { nom: 'inquiétant', g: 2.3 }];

/**
 * Dilemmes. delai : secondes de course pour répondre avant que la consigne décide ; rival : mètres en deçà desquels un concurrent compte ;
 * annonce : distance à laquelle on parle du bivouac ; poussiere : densité et durée avant de poser la question, puis silence ; effet : durée d'une attaque ou d'un relâchement.
 */
export const DILEMMES = { delai: { avarie: 240, poussiere: 90 }, rival: 9000, annonce: 14000, poussiere: { dens: 0.2, duree: 50, silence: 2700 }, effet: { attaquer: 480, relacher: 150 },
  // Dilemmes lents : annoncés longtemps à l'avance, sur la foi de la prévision. horizon : m de route où l'on regarde ; zone : m concernés ; silence : s avant d'en reposer un semblable
  lent: { horizon: [55e3, 130e3], zone: 45e3, silence: 5.5 * 3600, vitesse: 72, crue: 0.62, ciel: 0.6 },
  // Équipier malade : cas par heure ; duree : heures, cachée ; menage : part qui en reste en levant le pied ; fatigue et nav : effets ; repos : min au bivouac pour le remettre sur pied ; delai : s pour répondre
  malade: { parHeure: 0.028, duree: [1, 6], menage: 0.5, fatigue: 0.7, nav: 1.8, repos: 60, delai: 5400 },
};
/** Situations où une consigne répond à la place du joueur : nom et ce qu'il faut savoir. */
export const SITUATIONS = {
  avarie: ['Une pièce lâche', 'L’équipage ne connaît pas la gravité réelle : son avis se trompe parfois, dans les deux sens.'],
  poussiere: ['Coincé dans la poussière', 'On voit mal derrière un autre, mais ses traces montrent le chemin.'],
  crue: ['Des gués en crue devant', 'L’eau freine et peut entrer dans le moteur. Elle finit par redescendre, s’il ne pleut plus.'],
  ciel: ['Le ciel se gâte devant', 'Passer plus tôt ou plus tard change parfois tout, parfois rien : la prévision se trompe.'],
  malade: ['Un équipier malade', 'Personne ne sait combien de temps cela durera.'],
};
/**
 * Alertes sur téléphone, au choix de chaque appareil : [nom, quand, active au départ]. avance : s avant le départ ; calme : s entre deux alertes
 * du même genre, pour les incidents et les messages.
 */
export const ALERTES = { decision: ['Décision à prendre', 'ton équipage attend ta réponse', true], depart: ['Départ proche', 'peu avant le départ, inscrit ou non', true], arrivee: ['Arrivée', 'ta voiture franchit la ligne', true], incident: ['Gros incident', 'avarie, crevaison, sortie de route de ta voiture', false], message: ['Message d’un joueur', 'quelqu’un écrit à tous', false], nouvelle: ['Nouvelle course', 'un nouveau parcours est ouvert', false] };
export const RYTHME_ALERTES = { avance: 1800, calme: 900 };
/** Temps forts : tete : s en tête avant d'en parler ; duel : dépassements entre deux équipes, en tant de secondes. */
export const RECIT = { tete: 900, duel: [3, 2700] };
/** Relevés de la vue « Course » : un temps par équipe tous les tant de km. */
export const SUIVI = { pas: 20 };
/** Résumé au retour : absence : s de course sans regarder avant d'en proposer un ; lignes : événements montrés au plus. */
export const RETOUR = { absence: 900, lignes: 40 };
/** Ordre préparé pour un bivouac : ce que fait l'équipage selon ce qu'il y trouve, sans attendre de réponse. */
export const RIVAL = { plan: 'Suivre le plan', contre: 'Passer si un rival s’arrête', imiter: 'Faire comme le rival', file: 'Passer s’il faut attendre' };
/**
 * Caractère des équipes de l'ordinateur. pas : s entre deux réflexions ; tenue : s pendant lesquelles une humeur dure au moins ;
 * chasse, menace : s d'écart qui les font réagir ; calme : s d'avance et de retard qui les font lever le pied ; finale : part du parcours où l'on tente tout ;
 * frais : fatigue et dégâts au-delà desquels on n'attaque plus ; file : s d'attente au bivouac qui font passer son chemin ; ciel : risque de mauvais temps qui change le plan.
 */
export const BOTS = { pas: 300, tenue: 3600, chasse: 240, menace: 180, calme: 900, finale: 0.75, frais: [0.6, 0.5], file: 240, ciel: 0.55 };
/** Consignes appliquées quand le joueur ne répond pas. */
export const CONSIGNES = {
  avarie: { equipage: 'Laisser l’équipage juger', reparer: 'Réparer tout de suite', menager: 'Rouler doucement', risquer: 'Garder le rythme' },
  poussiere: { suivre: 'Rester derrière', attaquer: 'Tenter de passer', relacher: 'Laisser filer' },
  crue: { foncer: 'Passer au rythme prévu', pas: 'Traverser au pas', attendre: 'Attendre la décrue' },
  ciel: { plan: 'Garder le plan', forcer: 'Accélérer avant', lever: 'Lever le pied avant' },
  malade: { continuer: 'Continuer', menager: 'Rouler doucement', repos: 'Dormir au bivouac' },
};

/** Bifurcations : ouvrir la piste est difficile, suivre des traces aide. Facteurs sur le risque d'erreur ; voitures : nombre de passages qui donnent de belles traces. */
export const TRACES = { ouvreur: 1.6, suivi: 0.6, voitures: 5 };

/**
 * Terrain vivant : le chemin change avec les passages, la pluie, le vent et l'altitude. Listes dans l'ordre des sols (SURFACES).
 * passages : voitures qui suffisent à nettoyer la piste, ou à la creuser ; balai : adhérence perdue par celui qui ouvre sur sol sec, couvert de gravier libre et
 * de poussière ; ornieres : dureté que les passages ajoutent ; sec : part de cet effet quand le sol est sec ; moyenne : voitures déjà passées, pour l'estimation ;
 * gue : dureté ajoutée par une crue ; eau : résistance de l'eau, basse puis en crue ; pas : m/s dans un gué haut quand la consigne est d'y aller au pas ; noyade : avaries par heure passée dans l'eau d'une crue à 30 km/h, au cube de la vitesse ; montee : heures écoulées depuis la pluie et part de la crue qui en vient ;
 * vent : m/s par grand vent ; plateau : altitude des plus hauts plateaux, en m ; air : puissance perdue par km d'altitude ; froid : degrés perdus par m ; tempere : altitude sans correction.
 */
export const TERRAIN = {
  passages: 8, balai: [0.02, 0.05, 0.012, 0.025, 0.035, 0.005], ornieres: [0.07, 0.02, 0, 0.12, 0.04, 0], sec: 0.3, moyenne: 5,
  gue: 0.5, eau: [0.03, 0.14], noyade: 12, pas: 7, montee: [[0, 0.5], [0.8, 0.8], [1.7, 1], [2.8, 0.85], [4.5, 0.5], [7, 0.2]], haute: 0.6,
  vent: 11, plateau: 2400, air: 0.1, froid: 0.0035, tempere: 700,
};
/** Ordre de départ souhaité. Les équipes qui veulent la même place sont tirées au sort entre elles. */
export const DEPARTS = { devant: 'Parmi les premiers', milieu: 'Au milieu', derriere: 'Parmi les derniers' };

/** Jour et nuit, heures locales. */
export const SOLEIL = { lever: 6, coucher: 20 };

/**
 * Météo. averse : seuils du bruit qui font pleuvoir ; derive : km/h des masses de pluie ; sechage : heures pour sécher, de la nuit calme au plein soleil
 * venteux. voile : part de vitesse de pointe perdue dans un brouillard ou un sable épais. mauvais : humidité ou voile qui déclenchent la consigne.
 * flou : heures d'incertitude de la prévision, au départ et par heure d'avance.
 */
export const METEO = { averse: [0.25, 0.68], derive: 18, sechage: [2.4, 0.7], voile: 0.42, encrasse: 0.9, mauvais: 0.45, flou: [0.2, 0.1], flouMax: 2.2, confiance: 14 };

/** Raisons de lever le pied, dans l'ordre du code envoyé par le serveur. */
export const CAUSES = ['', 'virage', 'danger', 'chemin cassant', 'bosse, la voiture décollerait', 'voiture devant', 'mauvaise visibilité', 'arrêt prévu'];

/**
 * Erreurs du pilote. Il estime l'adhérence et les dangers au lieu de les connaître : l'incertitude est la somme de ces parts.
 * 0,03 veut dire qu'il se trompe en général de 3 %. Rien d'autre ne provoque une faute : la suite, c'est la physique.
 */
export const ERREURS = {
  parts: {
    base: { nom: 'Conditions idéales', court: '', v: 0.0264 },
    fatigue: { nom: 'Pilote épuisé', court: 'fatigue', v: 0.091 },
    nuit: { nom: 'Nuit noire, éclairage de base', court: 'nuit', v: 0.0273 },
    pluie: { nom: 'Sol détrempé', court: 'sol mouillé', v: 0.0318 },
    voile: { nom: 'Brouillard épais ou tempête de sable', court: 'on n’y voit rien', v: 0.03 },
    poussiere: { nom: 'Dans la poussière d’un concurrent', court: 'poussière', v: 0.0273 },
    pneus: { nom: 'Pneus à bout', court: 'pneus usés', v: 0.02 },
    degats: { nom: 'Direction et suspension détruites', court: 'voiture abîmée', v: 0.0255 },
  },
  placement: 2,   // m d'écart de placement par unité d'incertitude
  dangers: 2.2,     // un danger est plus dur à juger qu'un virage
  sentir: 0.5,    // s : délai pour sentir l'adhérence réelle une fois dans le virage
};

/** Risque affiché aux joueurs, selon la probabilité de sortir dans un virage pris à la limite du pilote. */
export const RISQUES = [{ nom: 'faible', max: 0.004 }, { nom: 'modéré', max: 0.015 }, { nom: 'élevé', max: 0.04 }, { nom: 'très élevé', max: 1 }];

/** Plan conseillé : on hausse l'allure sous le premier seuil d'incertitude, on la baisse au-dessus du second. */
export const PRUDENCE = { prudent: [0.0364, 0.091], equilibre: [0.0455, 0.109], attaque: [0, 0.073] };

/**
 * Fourchette autour du temps estimé. sortie, crevaison, erreur : secondes d'écart qu'un incident peut causer ; chance : part du temps total qui
 * échappe au calcul (trafic, trajectoires) ; meteo : même chose quand le temps est mal connu ; bas et haut : écarts affichés de chaque côté.
 */
export const FOURCHETTE = { sortie: 240, crevaison: 420, erreur: 200, avarie: 700, chance: 0.02, meteo: 0.12, bas: 1, haut: 1.4 };

/** Dégâts visibles de tous : seuils de fumée (moteur ou refroidissement) et de tôle abîmée (châssis). */
export const VISIBLE = { fumee: [0.4, 0.6, 0.8], tole: [0.12, 0.35, 0.6] };
/** Coût d'une sortie dans le talus : dégâts, et roue abîmée. Croît avec la vitesse du choc. */
export const TALUS = { degats: 0.009, exposant: 1.6, crevaison: 7, temps: 25, choc: 5 }; // crevaison : m/s de choc qui percent un pneu à peu près deux fois sur trois ; temps (s) et choc (m/s) : moyennes constatées, pour l'estimation
