// Calcule les sons dans un fil séparé : l'image reste fluide pendant ce temps.
import { MOTEURS, COUCHES, BOUCLES, BREFS, moteur, boucle, bref } from './synthese.js';

const envoyer = (cle, x, rpm) => postMessage({ cle, x, rpm }, [x.buffer]);
onmessage = ({ data: { variantes } }) => {
  for (const n of Object.keys(BREFS)) envoyer(`${n}0`, bref(n));
  for (const id of Object.keys(MOTEURS)) for (let k = 0; k < COUCHES; k++) for (const ch of [1, 0]) { const m = moteur(id, k, !!ch); envoyer(`${id}${k}${ch}`, m.x, m.rpm); }
  for (const n of Object.keys(BOUCLES)) envoyer(n, boucle(n));
  postMessage({ pret: true }); for (const [n, nb] of Object.entries(variantes)) for (let v = 1; v < nb; v++) envoyer(`${n}${v}`, bref(n, v)); postMessage({ fini: true });
};
