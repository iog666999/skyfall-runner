// Skyfall Runner hand-in program: copies the static game and its screenshots
// into the output directory and writes the dossier the judge reads.
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Self-check before hand-in: the game entry page and 3-4 screenshots must be
// present, or the gate would refuse the entry before the judge sees it.
import { existsSync, readdirSync } from 'node:fs';
if (!existsSync(join(here, 'game', 'index.html')))
  throw new Error('game/index.html is missing');
const shots = readdirSync(join(here, 'screenshots'))
  .filter((name) => /\.(png|jpe?g)$/i.test(name)).sort();
if (shots.length < 3 || shots.length > 4)
  throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots.length}`);

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log('skyfall-runner: game, screenshots and dossier.json written to', outDir);
