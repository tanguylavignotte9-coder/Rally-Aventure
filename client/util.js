// Petits outils d'interface. Tous les textes venant des joueurs passent par textContent.
export function h(tag, props = {}, ...enfants) {
  const [nom, ...cls] = tag.split('.'), el = document.createElement(nom || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'style') el.style.cssText = v; else if (k === 'bulle') bulle(el, v); else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
    if (k.startsWith('aria-')) el.setAttribute(k, String(v));
  }
  for (const e of enfants.flat(Infinity)) if (e !== null && e !== undefined && e !== false) el.append(e);
  return el;
}
export function s(tag, props = {}, ...enfants) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) if (v !== undefined) el.setAttribute(k, v); el.append(...enfants.flat().filter((e) => e !== null && e !== undefined)); return el;
}
const B = () => document.getElementById('bulle');
export function montrerBulle(txt, x, y) { const b = B(); b.textContent = txt; b.hidden = false; const r = b.getBoundingClientRect(); b.style.left = Math.max(6, Math.min(innerWidth - r.width - 6, x + 14)) + 'px'; b.style.top = Math.max(6, y - r.height - 12 < 6 ? y + 18 : y - r.height - 12) + 'px'; }
export const cacherBulle = () => { B().hidden = true; };
export function bulle(el, txt) {
  el.addEventListener('pointermove', (e) => montrerBulle(typeof txt === 'function' ? txt(e) : txt, e.clientX, e.clientY)); el.addEventListener('pointerleave', cacherBulle);
  el.addEventListener('focus', () => { const r = el.getBoundingClientRect(); montrerBulle(typeof txt === 'function' ? txt() : txt, r.left, r.top); }); el.addEventListener('blur', cacherBulle);
}
export function toast(txt, niveau = 'ok') { const d = h('div', { class: niveau }, txt); document.getElementById('toasts').append(d); setTimeout(() => d.remove(), txt.length > 120 ? 20000 : 4200); }
export const duree = (t) => { t = Math.max(0, Math.round(t / 60)); return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, '0')}`; };
export const minutes = (t) => (t < 90 ? `${Math.round(t)} s` : t < 5400 ? `${Math.round(t / 60)} min` : duree(t));
export const heure = (x) => { const m = Math.round((((x % 24) + 24) % 24) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** Heure à venir : arrondie, car ce n'est qu'une prévision. */
export const vers = (x) => heure(Math.round(x * 6) / 6);
export const ecart = (e) => (e === null ? 'à venir' : e < 0.05 ? 'Leader' : e < 60 ? `+${e.toFixed(1)}` : e < 3600 ? `+${Math.floor(e / 60)}:${String(Math.floor(e % 60)).padStart(2, '0')}` : `+${Math.floor(e / 3600)}h${String(Math.floor((e % 3600) / 60)).padStart(2, '0')}`);
export const pc = (v) => `${Math.round(v * 100)} %`;
export const COUL_SURF = ['#c98500', '#3987e5', '#d95926', '#199e70', '#9085e9', '#d55181'];
