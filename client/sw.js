// Reçoit les alertes quand le jeu est fermé. Ne garde aucun fichier en cache : le jeu change souvent.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => { let m = {}; try { m = e.data.json(); } catch { /* message vide */ } e.waitUntil(self.registration.showNotification(m.titre || 'Rally-Aventure', { body: m.texte || '', tag: m.sujet, icon: '/icone.svg', lang: 'fr' })); });
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then((L) => (L[0] ? L[0].focus() : self.clients.openWindow('/')))); });
