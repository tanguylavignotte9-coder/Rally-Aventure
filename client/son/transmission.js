// Régime moteur entendu. La physique du serveur n'a ni boîte ni patinage : ce modèle déduit un régime crédible de la vitesse, du gaz et de la glisse.
// Il ne sert qu'au son et n'a aucun effet sur la course.
import { clamp, lerp } from '../../shared/rng.js';

const ETAGES = [0.2, 0.33, 0.48, 0.65, 0.83, 1]; // vitesse au régime maximal de chaque rapport, en part de la pointe
const COUPURE = 0.13, REPOS = 0.55; // s : durée d'un changement, temps minimal entre deux

export class Transmission {
  /** m : MOTEURS[…], vmax en m/s. */
  constructor(m, vmax) { this.m = m; this.pointe = vmax * 1.08; this.k = 0; this.rpm = m.ralenti; this.gaz = 0; this.depuis = 9; this.coupe = 0; }
  /** Avance de dt secondes. Renvoie le régime, la charge (0 pied levé, 1 à fond) et le passage de rapport éventuel (−1, 0, 1). */
  maj(dt, { v, gaz = 0, frein = 0, glisse = 0, air = false }) {
    const m = this.m, plage = m.max - m.ralenti; v = Math.abs(v); this.gaz += (gaz - this.gaz) * (1 - Math.exp(-dt / 0.5)); this.depuis += dt; this.coupe = Math.max(0, this.coupe - dt); let passe = 0, cible;
    const emballe = gaz * (0.22 * Math.min(1, glisse * 1.6) + (air ? 0.25 : 0));
    if (m.variateur) cible = m.ralenti + plage * clamp((v < 1 ? 0.25 : 0.42) * gaz + 0.55 * (v / this.pointe) * (0.55 + 0.45 * gaz) + 0.12 * Math.min(1, v / 8), 0, 1);
    else {
      const rap = () => (v / (this.pointe * ETAGES[this.k])) * m.max;
      if (this.depuis > REPOS && !air) {
        if (rap() > m.max * lerp(0.66, 0.94, this.gaz) && this.k < ETAGES.length - 1) { this.k++; passe = 1; }
        else if (this.k > 0 && rap() < m.max * lerp(0.38, 0.54, Math.max(this.gaz, 0.8 * frein)) && (v / (this.pointe * ETAGES[this.k - 1])) < 0.93) { this.k--; passe = -1; }
        if (passe) { this.depuis = 0; this.coupe = COUPURE; }
      }
      cible = Math.max(rap(), m.ralenti + (this.k === 0 ? 0.32 * gaz * plage : 0)); // au démarrage, l'embrayage patine
    }
    cible = clamp(cible * (1 + emballe), m.ralenti, m.max); this.rpm += (cible - this.rpm) * (1 - Math.exp(-dt / (m.variateur ? 0.28 : 0.055)));
    return { rpm: this.rpm, charge: this.coupe ? 0.1 : gaz, rapport: this.k + 1, passe };
  }
}
