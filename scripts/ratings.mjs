#!/usr/bin/env node
/**
 * Compare the difficulty ratings in a player-data export (Settings → Playtest data
 * → Export in the app) with the model's player effort. Nothing is stored: the
 * export is for understanding where the model is wrong. See docs/DIFFICULTY.md.
 *
 *   npm run ratings -- <geolight-player-data-….json>
 *
 * Prints one row per rated campaign level (rating, first solve's active time, board
 * changes, hints, effort and grade), sorted by rating, then the rank agreement
 * (Spearman) of effort with ratings and with time. Daily puzzles and unknown ids are
 * listed apart. A level whose rating and effort disagree is worth a look.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [file] = process.argv.slice(2);
if (!file) {
  console.log('Usage: npm run ratings -- <geolight-player-data-….json>');
  process.exit(1);
}
const data = JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8'));
if (data.format !== 'geolight-player-data') throw new Error(`${file} is not a Geolight player-data export`);

/** Spearman rank correlation (ties share the mean rank). */
function spearman(a, b) {
  const rank = (v) => {
    const order = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]);
    const r = new Array(v.length);
    for (let i = 0; i < order.length; ) {
      let j = i;
      while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
      for (let k = i; k <= j; k++) r[order[k][1]] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const ra = rank(a);
  const rb = rank(b);
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(ra);
  const mb = mean(rb);
  let cov = 0;
  let va = 0;
  let vb = 0;
  ra.forEach((x, i) => {
    cov += (x - ma) * (rb[i] - mb);
    va += (x - ma) ** 2;
    vb += (rb[i] - mb) ** 2;
  });
  return cov / Math.sqrt(va * vb);
}

const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, ws: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const { LEVELS, WORLDS } = await server.ssrLoadModule('/src/levels/index.ts');
  const { playerEffort } = await server.ssrLoadModule('/src/level/effort.ts');
  const { worldLevels } = await server.ssrLoadModule('/src/level/worlds.ts');
  const plays = data.save.plays ?? [];

  const rows = [];
  const other = [];
  for (const [id, { rating }] of Object.entries(data.save.ratings ?? {})) {
    const level = LEVELS.find((l) => l.id === id);
    if (!level) {
      other.push(id);
      continue;
    }
    const mine = plays.filter((p) => p.level === id);
    const first = mine.find((p) => p.first) ?? mine[0];
    const effort = playerEffort(level);
    rows.push({
      level: id,
      world: WORLDS.find((w) => worldLevels(w).includes(id) || w.shadow === id)?.id ?? '',
      rating,
      'first solve (active s)': first?.seconds ?? '',
      changes: first?.changes ?? '',
      hints: first?.hints ?? '',
      solves: mine.length,
      effort: Math.round(effort.tries),
      grade: effort.grade,
    });
  }
  rows.sort((a, b) => a.rating - b.rating || a.effort - b.effort);
  console.table(rows);
  if (other.length) console.log(`Not campaign levels (daily puzzles or unknown ids), left out: ${other.join(', ')}`);
  if (rows.length >= 3) {
    console.log(`Effort vs rating: Spearman ${spearman(rows.map((r) => r.rating), rows.map((r) => r.effort)).toFixed(2)} over ${rows.length} levels.`);
    const timed = rows.filter((r) => typeof r['first solve (active s)'] === 'number');
    if (timed.length >= 3) {
      const t = timed.map((r) => r['first solve (active s)']);
      console.log(`Effort vs first-solve time: ${spearman(t, timed.map((r) => r.effort)).toFixed(2)}; rating vs time: ${spearman(t, timed.map((r) => r.rating)).toFixed(2)} over ${timed.length} levels.`);
    }
  }
  console.log('Replays are rated lower than first sight: prefer ratings of levels the player met for the first time.');
} finally {
  await server.close();
}
