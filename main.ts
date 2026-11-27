// Token Radar v2 (model radar-3) — the entrypoint (Node 22, standard library only).
//
// What it does, in order:
//   1. reads the sealed snapshot (from --input, default /input/snapshot.json),
//   2. scores every pre-token protocol with the model in lib/model.ts
//      (TVL, 7-day change and age with no token — never a name list),
//   3. writes /output/board.json (the ranked board, 226 rows: all 40
//      watchlist protocols plus all 186 rankable pre-token protocols below
//      the $50M floor — the whole early radar, not a top-160 cut) and
//      /output/data.js (the same rows, as a script the dashboard reads),
//   4. copies dashboard/ and screenshots/ into /output,
//   5. writes /output/dossier.json with the vendored make.fun library,
//      last, so the scorer can rebuild it from this /output and compare bytes.
//
// Determinism: the board is a pure function of the snapshot and the dossier
// is a pure function of /output, so two runs write identical bytes. Nothing
// here reads the clock, the network or a random source.
//
// Run it from this directory:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const TEXT_CAP = 65_536;
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// Pick up `--name value` or `--name=value` from argv, else the fallback.
function opt(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && i + 1 < process.argv.length) return process.argv[i + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function die(message: string, code = 1): never {
  process.stderr.write(`token-radar: ${message}\n`);
  process.exit(code);
}

// Copy a directory's regular files into `dest`, skipping dot-names.
function copyFiles(from: string, dest: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(dest, { recursive: true });
  const names: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(dest, name));
    names.push(name);
  }
  return names;
}

const input = opt('input', '/input');
const snapshotPath = input.endsWith('.json') ? input : join(input, 'snapshot.json');
if (!existsSync(snapshotPath)) {
  die(`no snapshot at ${snapshotPath}: pass --input <snapshot.json|directory>`, 2);
}
const outDir = opt('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const refused = boardIssue(board, snapshot);
if (refused !== null) die(`board refused: ${refused}`);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, 'data.js'), dataScript(radar));

const dashboardFiles = copyFiles(join(ROOT, 'dashboard'), join(outDir, 'dashboard'));
const shots = copyFiles(join(ROOT, 'screenshots'), join(outDir, 'screenshots'));
if (shots.length < 3) {
  die(`screenshots/ holds ${shots.length} image(s): hand in 3, the board, a detail view and a filtered view`);
}
for (const name of shots) {
  if (!SHOT_NAME.test(name)) die(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
}

// The dossier goes last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, {
    text_max_bytes: TEXT_CAP,
    screenshots: { max: 4, max_bytes: 524_288 },
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

process.stdout.write(
  `token-radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token-radar: wrote ${join(outDir, 'board.json')}, ${join(outDir, 'data.js')}, ${join(outDir, 'dashboard')} (${dashboardFiles.length} files), ${join(outDir, 'screenshots')} (${shots.length} images), ${join(outDir, 'dossier.json')}\n`,
);
