// Voix du copilote : lit les notes du roadbook, les mêmes que celles du GPS. Des faits, jamais un conseil.
import { notesRoadbook } from '../../shared/route.js';

/** Prochaine annonce pour une voiture en s à la vitesse v, ou null. dit : position de la dernière note déjà annoncée. */
export function annonce(route, s, v, dit) {
  const L = notesRoadbook(route, Math.max(s + 5, dit + 1), s + 60 + v * 5 + 160, 1).filter((n) => n.type !== 'terrain'), a = L[0]; if (!a || a.s > s + 60 + v * 5) return null;
  const suite = [a]; for (const n of L.slice(1)) if (suite.length < 3 && n.s - suite.at(-1).s < 60) suite.push(n);
  const d = Math.round((a.s - s) / 50) * 50; return { txt: `${d >= 50 ? `${d} mètres, ` : ''}${suite.map((n) => n.txt.toLowerCase()).join(', puis ')}`, jusqua: suite.at(-1).s };
}
const synthese = () => globalThis.speechSynthesis;
/** Voix française de l'appareil, de préférence installée sur place. */
export const voixFrancaise = () => { const L = synthese()?.getVoices().filter((v) => /^fr/i.test(v.lang)) ?? []; return L.find((v) => v.localService) ?? L[0] ?? null; };

export class Copilote {
  constructor() { this.dit = -1; this.id = null; synthese()?.getVoices(); }
  suivre(route, id, q, volume) {
    if (id !== this.id || q.s < this.s - 50) { this.taire(); this.id = id; this.dit = q.s; } this.s = q.s; if (q.etat !== 1 || q.v < 4 || !synthese() || synthese().speaking) return;
    const a = annonce(route, q.s, q.v, this.dit), voix = a && voixFrancaise(); if (!voix) return; this.dit = a.jusqua;
    const m = new SpeechSynthesisUtterance(a.txt); m.voice = voix; m.lang = voix.lang; m.rate = 1.2; m.volume = volume; synthese().speak(m);
  }
  get parle() { return !!synthese()?.speaking; }
  taire() { if (this.parle) synthese().cancel(); this.id = null; }
}
