# Rally-Aventure — décisions de conception

Rallye-raid télévisé de 24 h en temps réel, multijoueur navigateur (PC + smartphone), pour un cercle d'amis.
Serveur Node sur PC personnel, exposé par tunnel Cloudflare. Interface et textes en français.

## Décidé avec l'auteur du projet
- **La course suit toujours une route ou un chemin tracé. Jamais de zone ouverte ni de hors-piste.** Le parcours traverse plusieurs biomes.
- Le joueur est stratège (matériel, plan, consignes) ; un pilote IA conduit.
- Raid continu A → B d'environ 24 h, avec bivouacs. Départs rapprochés, classement au temps.
- V1 : une voiture par joueur + 10 bots.
- Courses indépendantes, même budget pour tous. Nouveau tracé à chaque course.
- Quelques visites par course suffisent : consignes automatiques. Accessible aux débutants, avec des outils pour comprendre et planifier.
- Conduite réaliste et émergente : aucun dépassement scripté. Une voiture double si elle a la puissance, la place et la trajectoire.
- 3D stylisée soignée, sans fichiers d'assets externes.
- Phase de développement : ne pas s'occuper des sauvegardes ni de la compatibilité entre versions.
- Git : pas de pull request, commit direct sur `main`.

## Architecture
- `shared/` : code commun serveur + navigateur (tracé, modèle, estimation, physique). Pas d'API Node ici.
- `server/` : HTTP + WebSocket, déroulé de la course. Le serveur fait autorité.
- `client/` : Three.js sans étape de build.
- `client/scene/` : `formes.js` (géométrie, végétation), `ouvrages.js` (bâtiments, animaux, lieux de vie par biome), `monde.js` (terrain, route, pose du décor), `voitures.js`, `tele.js` (caméras). Le décor reste toujours hors de la chaussée (`Monde.libre`) et n'influe pas sur la physique.
- Règles chiffrées : une seule fois, dans `shared/regles.js` (temps, bornes, prix annexes), `shared/catalog.js` (matériel, équipages), `shared/model.js` (formules) et `shared/route.js` (sols, régions, dangers). L'interface les lit, elle ne recopie jamais un nombre. Les descriptions du catalogue n'en contiennent pas : `effets` les écrit.
- Wiki (`shared/wiki.js`, affiché par `client/ui/wiki.js`) : la référence pour les joueurs, toujours à jour. Aucun chiffre dans les textes, tout est calculé avec les fonctions du moteur ; les tests le vérifient, et exigent que tout élément du jeu y figure. **Quand un comportement change (pas seulement un nombre), relire et corriger les phrases du wiki dans le même commit** : aucun test ne peut le faire.
- Même route partout : le serveur et chaque navigateur recalculent le tracé depuis la graine. `shared/route.js` et `shared/rng.js` n'utilisent donc que `shared/exact.js` pour sin, cos, exp, log et puissances (jamais `Math.sin`, `**`, ni de tri au hasard) : le moindre écart d'arrondi change tout le parcours. `empreinte` le vérifie au chargement.
- Trajectoire idéale (`racingLine`, `shared/route.js`) : courbure minimale sous contrainte de largeur (ADMM), donc extérieur, corde, extérieur. Elle contourne les dangers qui ont un passage (`libre`).
- Pneus (`DERIVE`, `courbePneu`, `TRAIN`, `shared/model.js`) : une courbe par surface, avec un temps de réponse (0,7 m roulés). Voiture légèrement sous-vireuse (`TRAIN`) : il faut braquer pour tourner, les roues avant sont toujours engagées en virage. Sol meuble progressif, l'arrière glisse d'environ 5° ; sol dur précis.
- Dangers : `reliefDanger` sert à la fois aux suspensions et au dessin (`Monde.obstacle`). Tout ce qui fait ralentir doit se voir. `cause` (dernier octet de l'instantané) explique le ralentissement à l'écran.
- Pilote IA (`shared/car.js`) : `essai` prévoit trajectoire et vitesse, `raccord` repart de la trajectoire prévue et non de la position réelle, et sa longueur dépend de l'adhérence (un changement de file trop court met en tête-à-queue). `piloter` braque selon la courbure prévue, plus un rappel vers la ligne et un amortissement du lacet (indispensable : sans lui la voiture louvoie), et ne contre-braque que si l'arrière part plus que prévu. Il relâche le frein à mesure qu'il braque. Le volant passe par un bras qui a de l'inertie : ne pas l'asservir directement.
- Instantanés : 30 par seconde, 34 octets par voiture, avec position et cap exacts (`instantane`, `server/race.js`). `client/scene/tele.js` interpole en courbe avec un retard adapté au réseau (`horloge`, `etatA`) ; ne pas reconstruire la position depuis `s` et `d`, le tracé est une ligne brisée. La caméra de poursuite suit la direction de marche (`cap`), pas la caisse, pour que la glisse se voie.
- Mesurer avec `tools/telemetrie.js` avant et après toute modification de conduite, et toujours vérifier aussi en peloton (`npm run sim`) : les pertes de contrôle y apparaissent, pas en solo.
- Le compte est obligatoire avant tout écran (`portail` dans `client/main.js`). L'onglet Parcours est le premier.
- `npm test` ; `npm run sim` simule une course complète en accéléré.
