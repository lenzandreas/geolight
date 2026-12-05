#!/usr/bin/env node
/**
 * Merge the difficulty ratings from a player-data export (Settings → Playtest data
 * → Export in the app) into docs/difficulty-ratings.json, and print them next to
 * each level's solves. See docs/DIFFICULTY.md.
 *
 *   npm run ratings -- <geolight-player-data-….json> [--dry-run]
 *
 * A rating in the export replaces the file's rating for that level. Daily puzzles
 * and unknown ids are listed but not merged: the calibration test needs campaign levels.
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
for (const [id, { rating, at }] of Object.entries(data.save.ratings ?? {})) {
  const mine = plays.filter((p) => p.level === id);
  const first = mine.find((p) => p.first) ?? mine[0];
  const was = doc.ratings[id];
  const ok = known.has(id);
  if (ok && was !== rating) {
    doc.ratings[id] = rating;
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
    note: ok ? '' : 'not a campaign level, not merged',
  });
}
console.table(rows);
if (!dry && merged) {
  doc.ratings = Object.fromEntries(Object.entries(doc.ratings).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])));
  writeFileSync(target, JSON.stringify(doc, null, 2) + '\n');
}
console.log(`${merged} rating(s) ${dry ? 'would change' : 'merged into docs/difficulty-ratings.json'}. Next: npx vitest run tests/effort.test.ts`);
