/**
 * Daily puzzles made in the background (level/dailyWorker.ts). Where there are no workers, or one fails,
 * they are made here, which holds up the screen for a moment.
 */
import { dailyId, generateDaily } from '../level/daily';
import type { LevelDef } from '../level/schema';

const ready = new Map<string, LevelDef>();
/** Days being made, each with those waiting for it. */
const waiting = new Map<string, { puzzle: Promise<LevelDef>; done(level: LevelDef): void }>();
/** Started when first needed; null once it is known not to work. */
let worker: Worker | null | undefined;

function finish(key: string, level: LevelDef): void {
  ready.set(key, level);
  waiting.get(key)?.done(level);
  waiting.delete(key);
}

function giveUp(): void {
  worker?.terminate();
  worker = null;
  for (const key of [...waiting.keys()]) finish(key, generateDaily(key));
}

function theWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('../level/dailyWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<LevelDef>) => finish(e.data.id.slice(dailyId('').length), e.data);
    worker.onerror = giveUp;
  } catch {
    worker = null;
  }
  return worker;
}

/** A day's puzzle, if it has been made already. */
export const readyDaily = (key: string): LevelDef | undefined => ready.get(key);

/** Make a day's puzzle (once, however often it is asked for). */
export function loadDaily(key: string): Promise<LevelDef> {
  const made = ready.get(key);
  if (made) return Promise.resolve(made);
  const going = waiting.get(key);
  if (going) return going.puzzle;
  let done!: (level: LevelDef) => void;
  const puzzle = new Promise<LevelDef>((resolve) => (done = resolve));
  waiting.set(key, { puzzle, done });
  const w = theWorker();
  if (w) w.postMessage(key);
  // Let the screen that says so appear first.
  else setTimeout(() => finish(key, generateDaily(key)), 50);
  return puzzle;
}
