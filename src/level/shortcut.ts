import type { LevelDef, SolutionStep } from './schema';
import { solve } from './solver';

/**
 * Look for a way to solve a level with fewer tray pieces than its own solution takes, for at most `ms`
 * milliseconds. Null means none was found, which is no proof that there is none.
 */
export function findShortcut(level: LevelDef, ms: number): SolutionStep[] | null {
  const own = (level.solution ?? []).filter((s) => s.type).length;
  if (!own) return null;
  const search = { maxPieces: own - 1, maxSolutions: 1, maxMs: ms / 2 };
  const all = solve(level, search);
  if (all.solutions.length || all.exhausted) return all.solutions[0] ?? null;
  // Too much to try it all: the rest of the time goes to the likeliest tries, which reach deeper.
  return solve(level, { ...search, hunt: true }).solutions[0] ?? null;
}
