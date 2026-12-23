// Ouvre un tunnel Cloudflare gratuit (sans compte) vers le serveur du jeu et affiche le lien à partager.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), WIN = process.platform === 'win32';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
function port() {
  if (process.env.PORT) return +process.env.PORT;
  try { return JSON.parse(fs.readFileSync(path.join(RACINE, 'config.json'), 'utf8')).port || 8080; } catch { return 8080; }
}
async function jeuActif() {
  try { return (await (await fetch(`http://localhost:${port()}/`, { signal: AbortSignal.timeout(2000) })).text()).includes('Rally-Aventure'); } catch { return false; }
}

async function trouverCloudflared() {
  if (spawnSync('cloudflared', ['--version'], { stdio: 'ignore' }).status === 0) return 'cloudflared';
  const local = path.join(RACINE, 'outils', 'cloudflared.exe');
  if (fs.existsSync(local)) return local;
  if (!WIN) throw new Error('Installe cloudflared, puis relance.');
  console.log(' Première utilisation : téléchargement de cloudflared (outil officiel de Cloudflare)...');
  fs.mkdirSync(path.dirname(local), { recursive: true });
  const r = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-${process.arch === 'ia32' ? '386' : 'amd64'}.exe`);
  if (!r.ok) throw new Error(`Téléchargement impossible (${r.status}).`);
  const tmp = local + '.tmp'; await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, local); return local;
}

async function principal() {
  const exe = await trouverCloudflared();
  if (!(await jeuActif())) {
    if (!WIN) throw new Error('Le jeu ne tourne pas : lance d’abord « npm start ».');
    console.log(' Le jeu ne tourne pas encore : je le démarre dans une autre fenêtre...');
    spawn('cmd', ['/c', 'start', '', 'Lancer-Rally-Aventure.bat'], { cwd: RACINE, stdio: 'ignore', detached: true }).unref();
    let ok = false; for (let i = 0; i < 90 && !ok; i++) { await attendre(2000); ok = await jeuActif(); }
    if (!ok) throw new Error('Le jeu n’a pas démarré. Regarde le message dans l’autre fenêtre.');
  }
  console.log(' Ouverture du tunnel...');
  // Configuration vide : un fichier ~/.cloudflared/config.yml existant empêcherait le tunnel gratuit
  const vide = path.join(os.tmpdir(), 'rally-aventure-tunnel.yml'); fs.writeFileSync(vide, '');
  const p = spawn(exe, ['tunnel', '--config', vide, '--no-autoupdate', '--url', `http://localhost:${port()}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  let journal = '', lien = null, pret = false;
  const lire = (d) => {
    journal = (journal + d).slice(-20000);
    lien ??= journal.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0] ?? null;
    if (pret || !lien || !/Registered tunnel connection/.test(journal)) return;
    pret = true;
    const copie = WIN && spawnSync('clip', { input: lien }).status === 0;
    console.log(`\n ==============================================================\n\n   Lien à envoyer à tes amis${copie ? ' (déjà copié, fais Ctrl+V)' : ''} :\n\n   ${lien}\n\n ==============================================================\n\n S'il ne répond pas tout de suite, attends une minute et réessaie.\n Garde cette fenêtre ouverte : la fermer coupe l'accès à tes amis.\n Le lien change à chaque lancement.\n`);
  };
  p.stdout.on('data', lire); p.stderr.on('data', lire);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill());
  const delai = setTimeout(() => { if (!pret) console.log(' La connexion est plus longue que prévu, je continue d’essayer...'); }, 30e3);
  await new Promise((ok, ko) => { p.on('error', ko); p.on('close', ok); }); clearTimeout(delai);
  if (pret) console.log(' Le tunnel est fermé. Relance ce fichier pour obtenir un nouveau lien.');
  else { console.log(journal.split('\n').slice(-12).join('\n')); throw new Error('Cloudflare n’a pas ouvert le tunnel. Réessaie dans quelques minutes.'); }
}
principal().catch((e) => { console.error(`\n Problème : ${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`); process.exit(1); });
