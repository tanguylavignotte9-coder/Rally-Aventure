// Réglages du son, et vie du mixeur dans la page : un navigateur n'autorise le son qu'après un geste du joueur.
import { h, bulle } from '/util.js';
import { Son, lireReglages } from '/son/son.js';
import { Copilote, voixFrancaise } from '/son/copilote.js';

export function installerSon(app) {
  const R = lireReglages(), mobile = matchMedia('(pointer:coarse)').matches || innerWidth < 760; app.son = null; app.reglagesSon = R; app.copilote = null;
  const ouvrir = () => { try { app.son = new Son(R, { mobile }); app.son.preparer(); } catch (e) { console.warn('Son', e); R.actif = false; } };
  app.reglerSon = (x) => {
    Object.assign(R, x); if (R.actif && !app.son) ouvrir(); else if (!R.actif && app.son) { app.son.fermer(); app.son = null; } app.son?.regler();
    if (R.actif && R.copilote) app.copilote ??= new Copilote(); else { app.copilote?.taire(); app.copilote = null; }
    localStorage.setItem('son', JSON.stringify(R)); app.dire('son', R);
  };
  const geste = () => { if (R.actif && !app.son) app.reglerSon({}); else if (app.son && app.son.a.state !== 'running') app.son.a.resume(); };
  for (const e of ['pointerup', 'keydown']) addEventListener(e, geste, true);
  // Page cachée : le monde se tait. Sur ordinateur, les signaux restent audibles pour ne pas manquer une décision.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { app.copilote?.taire(); app.son?.taire(); if (mobile) app.son?.a.suspend(); } else if (mobile) app.son?.a.resume(); });
  app.dialogueSon = () => dialogueSon(app);
}
const CURSEURS = [['volume', 'Volume général', null], ['voitures', 'Voitures', 'Moteurs, pneus, glisse et chocs.'], ['ambiance', 'Ambiance', 'Vent, pluie, animaux, public et bivouacs.'], ['signaux', 'Signaux', 'Décision à prendre, ordre reçu, incident, dépassement, message.']];
function dialogueSon(app) {
  const d = document.getElementById('dialogue'), R = app.reglagesSon, voix = !!voixFrancaise();
  const curseur = ([k, nom, aide]) => { const v = h('span.muet', {}, `${Math.round(R[k] * 100)} %`), c = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(R[k]), disabled: !R.actif, oninput: () => { app.reglerSon({ [k]: +c.value }); v.textContent = `${Math.round(R[k] * 100)} %`; }, onchange: () => k === 'signaux' && app.son?.signal('decision', 0.3) }); const l = h('label.curseur', {}, h('span', {}, nom), v, c); if (aide) bulle(l, aide); return l; };
  const cop = h('input', { type: 'checkbox', disabled: !R.actif || !voix, onchange: () => app.reglerSon({ copilote: cop.checked }) }); cop.checked = R.copilote && voix;
  d.replaceChildren(h('h2', {}, 'Son'), h('button' + (R.actif ? '' : '.fort'), { onclick: () => { app.reglerSon({ actif: !R.actif }); dialogueSon(app); } }, R.actif ? 'Couper le son' : 'Activer le son'), ...CURSEURS.map(curseur),
    h('label.case', {}, cop, h('span', {}, 'Voix du copilote')), h('p.petit.muet', {}, voix ? 'Elle lit les virages et les dangers à venir de la voiture suivie, comme le GPS. Elle se tait quand le temps est accéléré.' : 'Cet appareil n’a pas de voix française installée.'),
    h('p', { style: 'margin-top:20px' }, h('button.discret', { onclick: () => d.close() }, 'Fermer'))); if (!d.open) d.showModal();
}
