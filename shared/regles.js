// Règles chiffrées du jeu, réunies ici pour n'exister qu'une fois.
// Le moteur, l'interface et le wiki lisent ces mêmes valeurs : changer un nombre ici le change partout.

export const COURSE = {
  bots: 10,             // équipes gérées par l'ordinateur
  ecartDepart: 45,      // s entre deux départs
  longueurKm: 1800,
  heureDepart: '18:00', // si config.json n'en donne pas
  dureeVisee: 24,       // h, ordre de grandeur annoncé aux joueurs
  pas: 0.02,            // s entre deux calculs de la physique
  envois: 30,           // instantanés par seconde envoyés aux navigateurs
  vitesses: [1, 5, 20, 60], // accélérations proposées à l'organisateur
};

/** Roues de secours embarquées et trains de pneus en réserve. */
export const RESERVE = { secoursMax: 3, secoursCout: 8, secoursKg: 24, trainCout: 14, trainsMax: 12 }; // k€ et kg par roue, k€ par train

/** Arrêts au bord du chemin, en secondes. « alea » : part tirée au hasard. */
export const INCIDENTS = {
  crevaison: { nom: 'Crevaison', base: 210 },
  meche: { nom: 'Répare un pneu', base: 800 },
  mecanique: { nom: 'Réparations', base: 300, parDegat: 4200, cible: 0.45 }, // ramène les organes très abîmés à « cible »
  panne: { nom: 'Panne sèche', base: 2700, litres: 80 },
  erreur: { nom: 'Demi-tour', base: 90, alea: 300 },
  enlise: { nom: 'Planté', base: 150, alea: 200 },
  repos: { nom: 'Pause', base: 1200 },
  bivouac: { nom: 'Bivouac' },
};
export const VARIATION = { min: 0.85, alea: 0.3 }; // une réparation dure de 85 à 115 % du temps prévu

/** Service au bivouac, en secondes. */
export const SERVICE = { base: 90, essence: 40, litresParSeconde: 1.1, pneus: 260, parDegat: 2300 };
/** Repos : min pour que la fatigue soit divisée par e, et durées choisies par la consigne automatique. */
export const REPOS = { constante: 45, court: 15, normal: 35, long: 50 };

/** Consignes automatiques : valeur de départ et bornes, en %. */
export const REGLES_DEFAUT = { pneus: 65, reparer: 45, repos: 60, duel: 'fairplay', urgence: 90 };
export const BORNES = { pneus: [20, 100], reparer: [10, 100], repos: [20, 100], urgence: [60, 100] };
/** Secondes à suivre de près avant que la voiture de devant se range. */
export const CEDER = { fairplay: 14, defendre: 100 };

/** Jour et nuit, heures locales. */
export const SOLEIL = { lever: 6, coucher: 20 };

/** Raisons de lever le pied, dans l'ordre du code envoyé par le serveur. */
export const CAUSES = ['', 'virage', 'danger', 'chemin cassant', 'bosse, la voiture décollerait', 'voiture devant', 'mauvaise visibilité', 'arrêt prévu'];

/**
 * Erreurs du pilote. Il estime l'adhérence et les dangers au lieu de les connaître : l'incertitude est la somme de ces parts, divisée par
 * son sang-froid. 0,03 veut dire qu'il se trompe en général de 3 %. Rien d'autre ne provoque une faute : la suite, c'est la physique.
 */
export const ERREURS = {
  parts: {
    base: { nom: 'Conditions idéales', court: '', v: 0.029 },
    fatigue: { nom: 'Pilote épuisé', court: 'fatigue', v: 0.1 },
    nuit: { nom: 'Nuit noire, éclairage de base', court: 'nuit', v: 0.03 },
    pluie: { nom: 'Sol détrempé', court: 'sol mouillé', v: 0.035 },
    poussiere: { nom: 'Dans la poussière d’un concurrent', court: 'poussière', v: 0.03 },
    pneus: { nom: 'Pneus à bout', court: 'pneus usés', v: 0.022 },
    degats: { nom: 'Direction et suspension détruites', court: 'voiture abîmée', v: 0.028 },
  },
  placement: 2,   // m d'écart de placement par unité d'incertitude
  dangers: 3,     // un danger est plus dur à juger qu'un virage
  sentir: 0.5,    // s : délai pour sentir l'adhérence réelle une fois dans le virage
};

/** Risque affiché aux joueurs, selon la probabilité de sortir dans un virage pris à la limite du pilote. */
export const RISQUES = [{ nom: 'faible', max: 0.004 }, { nom: 'modéré', max: 0.015 }, { nom: 'élevé', max: 0.04 }, { nom: 'très élevé', max: 1 }];

/** Plan conseillé : on hausse l'allure sous le premier seuil d'incertitude, on la baisse au-dessus du second. */
export const PRUDENCE = { prudent: [0.04, 0.1], equilibre: [0.05, 0.12], attaque: [0, 0.08] };

/** Coût d'une sortie dans le talus : dégâts, et roue abîmée. Croît avec la vitesse du choc. */
export const TALUS = { degats: 0.009, exposant: 1.6, crevaison: 7, temps: 25, choc: 5 }; // crevaison : m/s de choc qui percent un pneu à peu près deux fois sur trois ; temps (s) et choc (m/s) : moyennes constatées, pour l'estimation
