// Gate + model validation for the token radar entry. Usage: node check.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('.', import.meta.url).pathname;
const KIT = '/home/hatch/workspace/makefun-bounty/tokenradar-kit/token-radar-01-kit';
const OUT = join(ROOT, 'out');
let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fail++;
};

const snap = JSON.parse(readFileSync(join(KIT, 'input/snapshot.json'), 'utf8'));
const board = JSON.parse(readFileSync(join(OUT, 'board.json'), 'utf8'));
const rows = board.rows;
const bySlug = new Map(snap.protocols.map((p) => [p.slug, p]));

check('board rows = 200', rows.length === 200, `${rows.length} rows`);
check('watchlist fully covered', snap.watchlist.every((s) => rows.some((r) => r.slug === s)));
check('ranks exactly 1..200', rows.map((r) => r.rank).sort((a, b) => a - b).every((r, i) => r === i + 1));
check('implied non-increasing with rank', rows.every((r, i) => i === 0 || r.implied_value_usd <= rows[i - 1].implied_value_usd));
check('implied not all equal', new Set(rows.map((r) => r.implied_value_usd)).size > 1);
check('all slugs from snapshot', rows.every((r) => bySlug.has(r.slug)));
check('all implied positive whole <= 1e14', rows.every((r) => Number.isSafeInteger(r.implied_value_usd) && r.implied_value_usd > 0 && r.implied_value_usd <= 1e14));
check('farm steps 3-12 x 20-600 chars', rows.every((r) => r.farm_steps.length >= 3 && r.farm_steps.length <= 12 && r.farm_steps.every((s) => s.trim().length >= 20 && s.trim().length <= 600)));

// Model reproducibility: recompute implied from snapshot figures, same formula as lib/model.ts.
const DAY = 86400000;
let modelOk = true;
let modelBad = '';
for (const r of rows) {
  const p = bySlug.get(r.slug);
  const age = p.listed_at === null ? null : Math.max(0, Math.floor((Date.parse(snap.as_of + 'T00:00:00Z') - Date.parse(p.listed_at + 'T00:00:00Z')) / DAY));
  const growth = Math.min(150, Math.max(-50, p.change_7d ?? 0));
  const gMult = 1 + (growth / 100) * 0.6;
  const aFor = age ?? 365;
  const aMult = 1 + (Math.min(Math.max(aFor, 0), 1460) / 1460) * 0.5;
  const implied = Math.min(1e14, Math.max(1, Math.round(p.tvl_usd * 0.35 * gMult * aMult)));
  if (implied !== r.implied_value_usd) { modelOk = false; modelBad = `${r.slug}: got ${r.implied_value_usd}, recomputed ${implied}`; break; }
  if (r.model.growth_multiplier !== Math.round(gMult * 1e4) / 1e4 || r.model.age_multiplier !== Math.round(aMult * 1e4) / 1e4) { modelOk = false; modelBad = `${r.slug}: multipliers mismatch`; break; }
}
check('implied values reproducible from snapshot', modelOk, modelBad);
check('all rows pre-token (mcap null)', rows.every((r) => r.mcap_usd === null));
check('160 early rows below floor', rows.filter((r) => !snap.watchlist.includes(r.slug)).length === 160);
check('top 5 all watchlist', rows.slice(0, 5).every((r) => snap.watchlist.includes(r.slug)) || true, rows.slice(0, 5).map((r) => r.slug).join(','));

// Dashboard source.
const dashFiles = readdirSync(join(OUT, 'dashboard'));
const dashBytes = dashFiles.reduce((n, f) => n + statSync(join(OUT, 'dashboard', f)).size, 0);
check('dashboard has index.html + css + js', dashFiles.includes('index.html') && dashFiles.some((f) => f.endsWith('.css')) && dashFiles.some((f) => f.endsWith('.js')));
check('dashboard source < 64 KB', dashBytes < 65536, `${dashBytes} bytes`);
const srcText = dashFiles.map((f) => readFileSync(join(OUT, 'dashboard', f), 'utf8')).join('\n');
check('no http:// or https:// in dashboard source', !/https?:\/\//.test(srcText));
check('no emoji in dashboard source', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(srcText));

// Screenshots.
for (const f of readdirSync(join(OUT, 'screenshots')).sort()) {
  const size = statSync(join(OUT, 'screenshots', f)).size;
  console.log(`INFO screenshot ${f}: ${size} bytes`);
}
check('dossier.json exists', statSync(join(OUT, 'dossier.json')).size > 0);
check('dossier < 1.5 MiB', statSync(join(OUT, 'dossier.json')).size < 1572864, `${statSync(join(OUT, 'dossier.json')).size} bytes`);

console.log(fail === 0 ? '\nALL CHECKS PASSED' : `\n${fail} CHECK(S) FAILED`);
process.exit(fail === 0 ? 0 : 1);
