# Rally-Aventure

Rallye-raid télévisé de 24 heures en temps réel, jouable à plusieurs dans un navigateur, sur PC ou smartphone.
Tu choisis la voiture, tu lis le roadbook, tu planifies la stratégie. Ton équipage conduit, soumis à une vraie physique.

## Lancer le serveur

**Sous Windows** : double-clique sur `Lancer-Rally-Aventure.bat`. Il installe ce qu'il faut, démarre le serveur et ouvre le jeu. Seul prérequis : [Node.js](https://nodejs.org) (le fichier te guide s'il manque).

À la main :

1. Installer [Node.js](https://nodejs.org) (version 20 ou plus récente).
2. Dans le dossier du projet :

```
npm install
npm start
```

3. Ouvrir `http://localhost:8080`.

La fenêtre du serveur affiche le **code organisateur**. Dans le jeu : clique sur ton pseudo, saisis ce code, puis programme ou donne le départ. Tu peux aussi accélérer le temps (×5, ×20, ×60) pour tester.

Le fichier `config.json`, créé au premier lancement, contient le port, le code organisateur, l'heure de départ par défaut et la longueur du parcours. Sans aucun inscrit à l'heure dite, le départ est repoussé au lendemain.

## Inviter des amis avec Cloudflare

**Sous Windows** : double-clique sur `Lancer-Tunnel-Cloudflare.bat`. Il télécharge l'outil de Cloudflare la première fois, démarre le jeu si besoin, puis affiche et copie le lien à envoyer. Aucun compte n'est nécessaire.

À la main, avec [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) installé :

```
cloudflared tunnel --url http://localhost:8080
```

Partager l'adresse en `https://….trycloudflare.com` affichée. Elle change à chaque lancement ; pour une adresse fixe, créer un tunnel nommé avec son propre domaine.

Pendant la course, **le PC doit rester allumé et ne pas se mettre en veille**. Arrêter le serveur efface la course et les comptes : rien n'est sauvegardé pendant la phase de développement.

## Développement

| Commande | Rôle |
|---|---|
| `npm run dev` | redémarre le serveur à chaque modification |
| `npm test` | tests automatiques |
| `npm run sim -- 1` | simule une course complète (graine 1) en une à deux minutes |
| `npm run sim -- 1 206.3` | seulement les 206 premiers kilomètres |
| `node tools/telemetrie.js 3 60` | mesure la qualité de conduite sur 60 km (graine 3) |

Les choix de conception sont dans `CLAUDE.md`.
