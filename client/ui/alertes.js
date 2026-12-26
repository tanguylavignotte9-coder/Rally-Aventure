// Alertes sur cet appareil : l'équipage prévient quand une décision attend, même si le jeu est fermé.
import { h, toast } from '/util.js';
import { ALERTES } from '/shared/regles.js';

const octets = (b64) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const possible = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pomme = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const actif = () => localStorage.getItem('alertes') === 'oui' && possible() && Notification.permission === 'granted';
const enRoute = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();

const genres = () => { try { return JSON.parse(localStorage.getItem('genres-alertes')) ?? Object.keys(ALERTES).filter((g) => ALERTES[g][2]); } catch { return Object.keys(ALERTES).filter((g) => ALERTES[g][2]); } };
async function abonner(app, essai) {
  await navigator.serviceWorker.register('/sw.js'); const reg = await navigator.serviceWorker.ready, cle = octets(app.meta.cleAlertes); let a = await reg.pushManager.getSubscription();
  // Le serveur change de clé à chaque lancement : l'ancien abonnement ne sert plus
  if (a && String(new Uint8Array(a.options.applicationServerKey ?? 0)) !== String(cle)) { await a.unsubscribe(); a = null; }
  a ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle }); app.envoyer({ t: 'alertes', abonnement: a.toJSON(), essai, genres: genres() });
}
/** Remet l'abonnement à jour après une connexion, sans rien demander. */
export const reprendreAlertes = (app) => { if (actif()) abonner(app, false).catch((e) => console.warn('Alertes', e)); };

export function dialogueAlertes(app) {
  const cases = () => h('fieldset', {}, h('legend', {}, 'Me prévenir pour'), Object.entries(ALERTES).map(([g, [nom, quand]]) => h('label.case', {}, h('input', { type: 'checkbox', checked: genres().includes(g), onchange: (e) => { const s = new Set(genres()); if (e.target.checked) s.add(g); else s.delete(g); localStorage.setItem('genres-alertes', JSON.stringify([...s])); if (actif()) abonner(app, false).catch(rate); } }), h('span', {}, h('b', {}, nom), h('span.muet.petit', {}, ` : ${quand}`)))));
  const d = document.getElementById('dialogue'), fermer = h('button.discret', { onclick: () => d.close() }, 'Fermer'), corps = [];
  if (!window.isSecureContext) corps.push(h('p', {}, 'Les alertes demandent une adresse en https. Ouvre le jeu par l’adresse du tunnel, pas par celle du réseau local.'));
  else if (!possible()) corps.push(h('p', {}, pomme() ? 'Sur iPhone et iPad, ajoute d’abord le jeu à l’écran d’accueil : bouton Partager, puis « Sur l’écran d’accueil ». Ouvre-le ensuite depuis cette icône et reviens ici.' : 'Ce navigateur ne sait pas recevoir d’alertes. Essaie avec un autre.'));
  else if (Notification.permission === 'denied') corps.push(h('p', {}, 'Tu as refusé les alertes pour cette adresse. Tu peux changer d’avis dans les réglages du site, dans ton navigateur.'));
  else if (actif()) corps.push(h('p', {}, 'Cet appareil est prévenu quand le jeu n’est pas affiché.'), cases(), h('div.rang', {}, h('button', { onclick: () => abonner(app, true).catch(rate) }, 'Envoyer une alerte d’essai'), h('button', { onclick: async () => { localStorage.removeItem('alertes'); d.close(); const a = await enRoute(); if (a) { app.envoyer({ t: 'alertes', adresse: a.endpoint }); await a.unsubscribe(); } toast('Alertes coupées sur cet appareil.'); } }, 'Couper les alertes')));
  else corps.push(h('p', {}, 'Ton équipage peut te joindre sur cet appareil, même si le jeu est fermé.'), cases(), h('p.petit.muet', {}, 'L’adresse du tunnel change à chaque lancement : il faudra réactiver les alertes à la nouvelle adresse.'), h('button.fort', { onclick: async () => { d.close(); if ((await Notification.requestPermission()) !== 'granted') return toast('Alertes refusées par le navigateur.', 'erreur'); localStorage.setItem('alertes', 'oui'); abonner(app, true).catch(rate); } }, 'Activer les alertes'));
  function rate(e) { console.warn(e); localStorage.removeItem('alertes'); toast('Ce navigateur n’a pas pu activer les alertes.', 'erreur'); }
  d.replaceChildren(h('h2', {}, 'Alertes'), ...corps, h('p', { style: 'margin-top:20px' }, fermer)); if (!d.open) d.showModal();
}
