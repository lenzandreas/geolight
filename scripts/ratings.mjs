#!/usr/bin/env node
/**
 * Merge the difficulty ratings from a player-data export (Settings → Playtest data
 * → Export in the app) into docs/difficulty-ratings.json, and print them next to
 * each level's solves. See docs/DIFFICULTY.md.
 *
 *   npm run ratings -- <geolight-player-data-….json> [--dry-run]
 *
 * New ratings go to "pending" with the first solve's time, changes and hints. A level
 * rated before keeps its first rating (replays are rated lower); a different later
 * rating is noted as replayRating. Daily puzzles and unknown ids are listed but not
 * merged: the calibration test needs campaign levels. Moving ratings from "pending" to
 * "ratings" (the set the first test is held to) is a deliberate edit by hand.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [file, ...flags] = process.argv.slice(2);
if (!file) {
  console.log('Usage: npm run ratings -- <geolight-player-data-….json> [--dry-run]');
  process.exit(1);
}
const dry = flags.includes('--dry-run');
const data = JSON.parse(readFileSync(resolve(process.cwd(), file), 'utf8'));
if (data.format !== 'geolight-player-data') throw new Error(`${file} is not a Geolight player-data export`);

const flat = (path) => path.flatMap((item) => (typeof item === 'string' ? [item] : item.flatMap(flat)));
const known = new Set(JSON.parse(readFileSync(resolve(root, 'src/levels/worlds.json'), 'utf8')).flatMap((w) => [...flat(w.levels), ...(w.shadow ? [w.shadow] : [])]));
const target = resolve(root, 'docs/difficulty-ratings.json');
const doc = JSON.parse(readFileSync(target, 'utf8'));
const plays = data.save.plays ?? [];

const rows = [];
let merged = 0;
doc.pending ??= { ratings: {} };
doc.pending.ratings ??= {};
for (const [id, { rating, at }] of Object.entries(data.save.ratings ?? {})) {
  const mine = plays.filter((p) => p.level === id);
  const first = mine.find((p) => p.first) ?? mine[0];
  const ok = known.has(id);
  // The first rating of a level is kept: replays are rated up to 2.5 lower (docs/DIFFICULTY.md).
  const was = doc.ratings[id] ?? doc.pending.ratings[id]?.rating;
  const replay = was !== undefined && was !== rating;
  if (ok && was === undefined) {
    doc.pending.ratings[id] = {
      rating,
      firstSolveSeconds: first?.seconds ?? null,
      changes: first?.changes ?? null,
      hints: first?.hints ?? null,
      solves: mine.length,
      totalSeconds: mine.reduce((n, p) => n + (p.seconds ?? 0), 0),
    };
    merged++;
  } else if (ok && replay && doc.pending.ratings[id] && doc.pending.ratings[id].replayRating !== rating) {
    doc.pending.ratings[id].replayRating = rating;
    merged++;
  }
  rows.push({
    level: id,
    rating,
    before: was ?? '',
    rated: at.slice(0, 10),
    solves: mine.length,
    'first solve (active s)': first?.seconds ?? '',
    changes: first?.changes ?? '',
    undos: first?.undos ?? '',
    hints: first?.hints ?? '',
    note: !ok ? 'not a campaign level, not merged' : replay ? 'rated before: the first rating is kept' : '',
  });
}
console.table(rows);
if (!dry && merged) {
  doc.pending.ratings = Object.fromEntries(Object.entries(doc.pending.ratings).sort((a, b) => a[1].rating - b[1].rating || a[0].localeCompare(b[0])));
  writeFileSync(target, JSON.stringify(doc, null, 2) + '\n');
}
console.log(`${merged} rating(s) ${dry ? 'would be added to' : 'added to'} "pending" in docs/difficulty-ratings.json. Next: npx vitest run tests/effort.test.ts`);
