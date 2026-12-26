// Alertes sur téléphone (Web Push). Tout reste en mémoire : les clés et les abonnements changent à chaque lancement du serveur.
import * as webpush from 'web-push';
import { ALERTES } from '../shared/regles.js';

const cles = webpush.generateVAPIDKeys(), abonnes = new Map(); // adresse → { joueur, abonnement }
webpush.setVapidDetails('mailto:rally-aventure@example.com', cles.publicKey, cles.privateKey);
export const CLE_PUBLIQUE = cles.publicKey;
/** Services d'envoi des navigateurs : le serveur ne contacte aucune autre adresse. */
const SERVICES = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))$/;

export function abonner(joueur, a, essai = false, genres = null) {
  let u; try { u = new URL(a?.endpoint); } catch { return 'Alerte refusée par le navigateur.'; }
  const cle = (x, n) => typeof x === 'string' && x.length <= n && /^[\w-]+=*$/.test(x);
  if (u.protocol !== 'https:' || u.port || !SERVICES.test(u.hostname) || u.href.length > 1000 || !cle(a.keys?.p256dh, 120) || !cle(a.keys?.auth, 40)) return 'Ce navigateur utilise un service d’alerte inconnu.';
  let n = 0; for (const [k, x] of abonnes) if (x.joueur === joueur && k !== u.href && ++n >= 5) return 'Déjà cinq appareils prévenus : coupe les alertes sur l’un d’eux.';
  const choix = new Set(Object.keys(ALERTES).filter((g) => (Array.isArray(genres) ? genres.includes(g) : ALERTES[g][2])));
  abonnes.set(u.href, { joueur, choix, abonnement: { endpoint: u.href, keys: { p256dh: a.keys.p256dh, auth: a.keys.auth } } });
  if (essai) prevenir(joueur, { titre: 'Alertes activées', texte: 'Ton équipage pourra te joindre ici.', sujet: 'essai' }, 60, null);
  return null;
}
export const desabonner = (adresse) => { abonnes.delete(adresse); };
/** Joueurs qui ont au moins un appareil à prévenir. */
export const joignables = () => new Set([...abonnes.values()].map((x) => x.joueur));
/** genre : clé de ALERTES, ou null pour prévenir tous les appareils du joueur. duree : secondes pendant lesquelles l'alerte vaut encore la peine d'être livrée. */
export function prevenir(joueur, message, duree, genre) {
  for (const [k, x] of abonnes) if (x.joueur === joueur && (genre === null || x.choix.has(genre))) webpush.sendNotification(x.abonnement, JSON.stringify(message), { TTL: Math.max(30, Math.round(duree)), urgency: 'high', timeout: 10000 })
    .catch((e) => { if (e.statusCode === 404 || e.statusCode === 410) abonnes.delete(k); else console.log(`Alerte non livrée (${e.statusCode ?? e.code ?? 'réseau'}).`); });
}
