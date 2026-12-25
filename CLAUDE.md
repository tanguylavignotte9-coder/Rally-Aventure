# Rally-Aventure — décisions de conception

Rallye-raid télévisé de 24 h en temps réel, multijoueur navigateur (PC + smartphone), pour un cercle d'amis.
Serveur Node sur PC personnel, exposé par tunnel Cloudflare. Interface et textes en français.

## Décidé avec l'auteur du projet
- **La course suit toujours une route ou un chemin tracé. Jamais de zone ouverte ni de hors-piste.** Le parcours traverse plusieurs biomes.
- Le joueur est stratège (matériel, plan, consignes) ; un pilote IA conduit.
- Raid continu A → B d'environ 24 h, avec bivouacs. Départs rapprochés, classement au temps.
- V1 : une voiture par joueur + 10 bots.
- Pilotes et copilotes tous identiques : ni choix, ni archétype. Seuls la voiture, le plan et les décisions départagent.
- Affichage : des mots et des échelles relatives (jauges à crans, fourchettes) plutôt que des chiffres bruts, pour ne pas donner l'impression d'une course jouée d'avance. Les valeurs exactes vont dans le wiki.
- Courses indépendantes, même budget pour tous. Nouveau tracé à chaque course.
- Quelques visites par course suffisent : consignes automatiques. Accessible aux débutants, avec des outils pour comprendre et planifier.
- **Pas de meta** : aucun choix (voiture, option, consigne, réponse à un dilemme) ne doit être le meilleur partout. Toute option forte a un défaut, et le budget oblige à renoncer.
- **Le jeu informe au maximum et ne donne jamais la solution.** Il montre les dangers et l'enjeu des deux côtés ; pas de bouton « corriger », pas de classement d'alternatives, pas de verdict. Bienveillant avec les débutants par la clarté, pas par la réponse.
- Une course se gagne à moitié à la préparation, à moitié en course, sans punir celui qui ne passe que quelques fois.
- Un bon plan a plus de chances de gagner, sans garantie : les imprévus existent et peuvent frapper tout le monde.
- Conduite réaliste et émergente : aucun dépassement scripté. Une voiture double si elle a la puissance, la place et la trajectoire.
- 3D stylisée soignée, sans fichiers d'assets externes.
- Phase de développement : ne pas s'occuper des sauvegardes ni de la compatibilité entre versions.
- Git : pas de pull request, commit direct sur `main`.

## Architecture
- `shared/` : code commun serveur + navigateur (tracé, modèle, estimation, physique). Pas d'API Node ici.
- `server/` : HTTP + WebSocket, déroulé de la course. Le serveur fait autorité.
- `client/` : Three.js sans étape de build.
- `client/scene/` : `formes.js` (géométrie, végétation), `ouvrages.js` (bâtiments, animaux, lieux de vie par biome), `monde.js` (terrain, route, pose du décor), `voitures.js`, `tele.js` (caméras). Le décor reste toujours hors de la chaussée (`Monde.libre`) et n'influe pas sur la physique.
- Règles chiffrées : une seule fois, dans `shared/regles.js` (temps, bornes, prix annexes), `shared/catalog.js` (matériel), `shared/model.js` (formules) et `shared/route.js` (sols, régions, dangers). L'interface les lit, elle ne recopie jamais un nombre. Les descriptions du catalogue n'en contiennent pas : `effets` les écrit.
- Wiki (`shared/wiki.js`, affiché par `client/ui/wiki.js`) : la référence pour les joueurs, toujours à jour. Aucun chiffre dans les textes, tout est calculé avec les fonctions du moteur ; les tests le vérifient, et exigent que tout élément du jeu y figure. **Quand un comportement change (pas seulement un nombre), relire et corriger les phrases du wiki dans le même commit** : aucun test ne peut le faire.
- Même route partout : le serveur et chaque navigateur recalculent le tracé depuis la graine. `shared/route.js` et `shared/rng.js` n'utilisent donc que `shared/exact.js` pour sin, cos, exp, log et puissances (jamais `Math.sin`, `**`, ni de tri au hasard) : le moindre écart d'arrondi change tout le parcours. `empreinte` le vérifie au chargement.
- Trajectoire idéale (`racingLine`, `shared/route.js`) : courbure minimale sous contrainte de largeur (ADMM), donc extérieur, corde, extérieur. Elle contourne les dangers qui ont un passage (`libre`).
- Pneus (`DERIVE`, `courbePneu`, `TRAIN`, `shared/model.js`) : une courbe par surface, avec un temps de réponse (0,7 m roulés). Voiture légèrement sous-vireuse (`TRAIN`) : il faut braquer pour tourner, les roues avant sont toujours engagées en virage. Sol meuble progressif, l'arrière glisse d'environ 5° ; sol dur précis.
- Pression (`e.pr`, état de la voiture ; `plan.secteurs[].pr`, ce que veut le joueur) : elle change pendant n'importe quel arrêt, sinon l'équipage s'arrête exprès (`pressionVoulue`). Chaque pression doit gagner sur une part des étapes.
- Terrain vivant (`TERRAIN`, `regles.js`) : ouvrir la piste balaie le gravier sec, suivre roule dans les ornières (`creux`) des sols meubles mouillés, les gués montent après la pluie (`crue`, `meteo`), vent (`ventFace`, `trainee`) et altitude (`souffle`). Rien de tout cela ne change le tracé ni son empreinte. L'état du chemin passe par `c` (`conditions`) : le pilote le connaît, donc le cœur reste propre. `plan.depart` choisit la place au départ ; l'estimation suppose une place moyenne et ne tranche pas.
- Dangers : `reliefDanger` sert à la fois aux suspensions et au dessin (`Monde.obstacle`). Tout ce qui fait ralentir doit se voir. `cause` (dernier octet de l'instantané) explique le ralentissement à l'écran.
- Pilote IA (`shared/car.js`) : `essai` prévoit trajectoire et vitesse, `raccord` repart de la trajectoire prévue et non de la position réelle, et sa longueur dépend de l'adhérence (un changement de file trop court met en tête-à-queue). `piloter` braque selon la courbure prévue, plus un rappel vers la ligne et un amortissement du lacet (indispensable : sans lui la voiture louvoie), et ne contre-braque que si l'arrière part plus que prévu. Il relâche le frein à mesure qu'il braque. Le volant passe par un bras qui a de l'inertie : ne pas l'asservir directement.
- Conduite en deux couches, à ne jamais mélanger. **Le cœur** (`essai`, `piloter`) doit être propre dans toutes les conditions quand `doute` vaut 0 : pas de talus ni de tête-à-queue, il connaît l'adhérence et ralentit juste ce qu'il faut. **Les erreurs** passent toutes par `doute` (`incertitude`, `ERREURS`) : le pilote lit chaque virage et danger avec une erreur tirée une fois (`lecture`), l'allure fixe sa marge (`marge`), et la physique décide de la suite. Un nouveau malus = une nouvelle part dans `ERREURS.parts`, jamais une règle de faute à côté.
- Équilibre risque/récompense : Normal et Attaque proches en moyenne (Attaque plus dispersée), Maximum perdant s'il est tenu toute la course, se reposer rentable, les 4 voitures proches à budget égal. `estimer` contient le coût moyen des sorties (`PART_SORTIE`, `TALUS.temps`) : le recaler sur de vraies courses (`npm run equilibre`) après tout changement de conduite.
- Voiture de travers ou bloquée : `manoeuvrer` (marche avant et arrière au pas). `placer` n'est qu'un ultime secours, compté dans `R.nbSecours`.
- Instantanés : 30 par seconde, 34 octets par voiture, avec position et cap exacts (`instantane`, `server/race.js`). `client/scene/tele.js` interpole en courbe avec un retard adapté au réseau (`horloge`, `etatA`) ; ne pas reconstruire la position depuis `s` et `d`, le tracé est une ligne brisée. La caméra de poursuite suit la direction de marche (`cap`), pas la caisse, pour que la glisse se voie.
- Mesurer avec `tools/telemetrie.js` avant et après toute modification de conduite, et toujours vérifier aussi en peloton (`npm run sim`) : les pertes de contrôle y apparaissent, pas en solo.
- Le compte est obligatoire avant tout écran (`portail` dans `client/main.js`). L'onglet Parcours est le premier : c'est la page de détail (carte, roadbook).
- Préparer (avant) / Stratégie (pendant) = `client/ui/preparer.js` : parcours et plan lus ensemble. `frise.js` aligne terrain, météo, allure, risque et état prévu sur les mêmes kilomètres ; dessous, une étape à la fois avec ses réglages. `secteur.js` contient ce qui est partagé avec Parcours et le GPS (`gps.js`) : mêmes heures (`app.passage`), même météo, mêmes conseils partout.
- Météo (`shared/weather.js`) : `meteo(route, s, heure)` donne le vrai temps, calculé depuis la graine (fronts de pluie mobiles, brouillard, vent de sable, séchage) ; `prevision` montre au joueur une version floue à longue échéance. L'interface et le conseiller n'utilisent que `prevision`, jamais le vrai temps futur. `bulletin` regroupe les passages difficiles, `TEMPS` nomme chaque temps. `mauvaisTemps` et `allureTenue` (`model.js`) appliquent la consigne météo, pareil en course et dans l'estimation.
- Mots affichés : seuils et vocabulaire une seule fois, dans `shared/echelles.js` ; dessin des jauges dans `client/ui/jauges.js`.
- Lecture du plan (`shared/conseils.js`) : `lecture` rend des constats et des enjeux, sans correction (un test l'interdit). Le joueur compare lui-même deux plans avec un repère (`preparer.js`). Les styles sont des points de départ uniformes ; `planConseille` ne sert qu'aux bots et aux outils, jamais à l'interface. Les temps affichés sont arrondis à la demi-heure pour qu'on ne règle pas le plan à la minute.
- Caractère d'une course (`CARACTERES`, `shared/route.js`) : dominante de régions et climat tirés avec un hasard à part ; toutes les régions restent présentes.
- Équilibre du matériel : `npm run meta` cherche le meilleur ensemble sous le budget sur deux parcours de chaque caractère. À relancer après tout changement de `catalog.js` ou de formule ; viser environ la moitié des parcours au plus pour un même choix (l'échantillon est petit, vérifier sur plusieurs séries de graines).
- Avaries (`PANNES`, `tauxAvaries`, `tirerAvarie`, `model.js` ; `AVARIES`, `regles.js`) : la gravité (`pente`) est cachée et ne quitte jamais le serveur ; le joueur n'a que l'avis de l'équipage. L'estimation en compte le coût moyen.
- Dilemmes (`shared/dilemmes.js`) : `exposer` écrit la carte (pour, contre, jamais de conseil), `parDefaut` applique la consigne si le joueur ne répond pas, `repondreBot` décide pour l'ordinateur. Déclenchement et effets dans `Car.vivre` et `Car.trancher`. Un effet passe toujours par l'allure, un arrêt ou le plan, jamais par un résultat décidé d'avance.
- Dilemmes lents (`guetter`, `DILEMMES.lent`) : crue et ciel, annoncés une heure ou plus à l'avance d'après `prevision` ; `limite` (position) remplace `fin` (heure). Ordres préparés par bivouac (`plan.bivouacs[].rival`, `ordrePrepare`). Une réponse donnée en course passe toujours avant une consigne ou un ordre préparé.
- Retour du joueur : `Race.presence` garde une photo tant que le jeu est affiché chez lui, `client/ui/retour.js` montre les faits. Alertes Web Push : `server/alertes.js` (clés en mémoire, liste fermée de services d'envoi), `client/sw.js` sans cache.
- Rivaux : ouvrir la piste sans traces augmente les erreurs de route (`effetTraces`), suivre met dans la poussière.
- Noms de lieux (`shared/lieux.js`) : du monde entier, jamais typés d'une seule région, tirés avec un hasard à part pour ne pas changer le tracé.
- Classement : `classement()` au temps de course (départs compensés), `piste()` écart réel avec la voiture de devant.
- `config.json` ne contient aucune règle du jeu : il est écrit au premier lancement et figerait l'ancienne valeur.
- `npm test` ; `npm run sim` simule une course complète en accéléré ; `npm run equilibre` compare les allures ; `npm run meta` cherche les choix toujours gagnants.
