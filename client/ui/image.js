// Réglage de la finesse de l'image 3D, propre à chaque appareil.
import { h } from '/util.js';

export const NIVEAUX = [['auto', 'Automatique', 'Léger sur téléphone et tablette, normal ailleurs. La netteté baisse seule si l’appareil peine.'], ['leger', 'Léger', 'Moins de végétation et d’effets : plus fluide, et moins gourmand en batterie.'], ['beau', 'Beau', 'Ombres lointaines, plus de détails et d’effets. Pour une bonne carte graphique.']];
export function preparerImage(app) {
  const lu = localStorage.getItem('graphismes'); app.qualite = NIVEAUX.some(([k]) => k === lu) ? lu : 'auto'; let suivi = 0;
  app.dialogueImage = () => {
    const d = document.getElementById('dialogue'), etat = h('p.petit.muet'), dire = () => { etat.textContent = app.tele?.pret ? `Dernière mesure : ${Math.round(app.tele.fps)} images par seconde.` : 'Ouvre « Direct » pour mesurer la fluidité.'; };
    const choix = NIVEAUX.map(([k, nom, aide]) => { const c = h('input', { type: 'radio', name: 'graphismes', value: k, onchange: () => { app.qualite = k; localStorage.setItem('graphismes', k); app.tele?.regler(k); } }); c.checked = app.qualite === k; return h('label.case', {}, c, h('span', {}, h('b', {}, nom), h('br'), h('span.petit.muet', {}, aide))); });
    clearInterval(suivi); suivi = setInterval(() => (d.open && etat.isConnected ? dire() : clearInterval(suivi)), 1000); dire();
    d.replaceChildren(h('h2', {}, 'Image'), ...choix, etat, h('p', { style: 'margin-top:20px' }, h('button.discret', { onclick: () => d.close() }, 'Fermer'))); if (!d.open) d.showModal();
  };
}
