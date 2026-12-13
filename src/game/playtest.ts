/**
 * Playtest data: how hard players found levels, to calibrate the difficulty model
 * (src/level/effort.ts, docs/DIFFICULTY.md).
 *
 * After a solve the win card asks how hard the level felt, and every solve is
 * logged (time, changes, undos, hints). Settings → Playtest data → Export saves it
 * all as one JSON file to hand to a person or an AI agent. This is temporary:
 * set ASK_DIFFICULTY to false once there are enough ratings.
 */
import type { LevelDef } from '../level/schema';
import { worldLevels, type WorldDef } from '../level/worlds';
import type { PlayRecord, Progress } from './progress';
import { starsFor, type Session } from './session';

/** Ask "How hard did that feel?" on the win card. */
export const ASK_DIFFICULTY = true;

/** The answers, 1 to 5. */
export const DIFFICULTY_SCALE = [1, 2, 3, 4, 5] as const;

/** The solve that just happened, for the log. */
export function playRecord(session: Session, first: boolean, now = Date.now()): PlayRecord {
  const { stats } = session;
  return {
    level: session.level.id,
    at: new Date(now).toISOString(),
    seconds: Math.round(session.clock.elapsed(now) / 1000),
    wallSeconds: Math.round((now - stats.startedAt) / 1000),
    changes: stats.changes,
    undos: stats.undos,
    resets: stats.resets,
    hints: session.hintsUsed,
    pieces: session.placedCount,
    stars: starsFor(session),
    first,
  };
}

export interface PlayerDataExport {
  format: 'geolight-player-data';
  version: 1;
  exportedAt: string;
  about: string;
  /** Where each campaign level sits: its world and its place in the world (1 = first). */
  levels: Record<string, { world: string; index: number; name: string }>;
  /** The whole save: best results, settings, ratings and the play log. */
  save: Progress['data'];
}

export function exportPlayerData(progress: Progress, worlds: WorldDef[], levels: LevelDef[], now = new Date()): PlayerDataExport {
  const byId = new Map(levels.map((l) => [l.id, l]));
  const where: PlayerDataExport['levels'] = {};
  for (const w of worlds) {
    worldLevels(w).forEach((id, i) => (where[id] = { world: w.id, index: i + 1, name: byId.get(id)?.name.en ?? id }));
    if (w.shadow) where[w.shadow] = { world: w.id, index: 0, name: byId.get(w.shadow)?.name.en ?? w.shadow };
  }
  return {
    format: 'geolight-player-data',
    version: 1,
    exportedAt: now.toISOString(),
    about:
      'Geolight player data. save.ratings: how hard each level felt, 1 (trivial) to 5 (very hard). save.plays: one record per solve ' +
      '(seconds: active playing time, paused while the level is off screen or the page hidden, with pauses without input counted as at most 2 minutes; wallSeconds: clock time from first opening the level; board changes, undos, resets, hints, pieces, stars, first solve or not). save.levels: best result per level. ' +
      'Level ids starting with "daily-" are generated daily puzzles; index 0 in "levels" marks a world\'s shadow level. ' +
      'To calibrate the difficulty model, merge save.ratings into docs/difficulty-ratings.json (npm run ratings -- <this file>) and follow docs/DIFFICULTY.md.',
    levels: where,
    save: structuredClone(progress.data),
  };
}
