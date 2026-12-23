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
- Trajectoire idéale (`racingLine`, `shared/route.js`) : courbure minimale sous contrainte de largeur (ADMM), donc extérieur, corde, extérieur. Elle contourne les dangers qui ont un passage (`libre`).
- Pneus (`DERIVE`, `courbePneu`, `shared/model.js`) : une courbe par surface. Sol meuble progressif, la voiture tourne en glisse (10 à 15°) ; sol dur précis. Ne pas les raidir : c'est ce qui rendait la voiture rigide.
- Dangers : `reliefDanger` sert à la fois aux suspensions et au dessin (`Monde.obstacle`). Tout ce qui fait ralentir doit se voir. `cause` (octet 21 de l'instantané) explique le ralentissement à l'écran.
- Pilote IA (`shared/car.js`) : `essai` prévoit trajectoire et vitesse, `raccord` repart de la trajectoire prévue et non de la position réelle, et sa longueur dépend de l'adhérence (un changement de file trop court met en tête-à-queue). `piloter` vise la courbure prévue plus un rappel vers la ligne, avec la dérive normale du sol en référence.
- Mesurer avec `tools/telemetrie.js` avant et après toute modification de conduite, et toujours vérifier aussi en peloton (`npm run sim`) : les pertes de contrôle y apparaissent, pas en solo.
- Le compte est obligatoire avant tout écran (`portail` dans `client/main.js`). L'onglet Parcours est le premier.
- `npm test` ; `npm run sim` simule une course complète en accéléré.
