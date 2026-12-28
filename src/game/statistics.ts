/**
 * What the statistics page shows, counted from the save: best results per level, the log of solves and
 * the daily puzzles. Levels solved before the log existed count, but have no time.
 */
import type { LevelDef } from '../level/schema';
import { worldLevels, type GalaxyDef } from '../level/worlds';
import type { Campaign } from './campaign';
import type { PlayRecord, Progress } from './progress';

export interface Count {
  got: number;
  all: number;
}

export interface GalaxyStatistics {
  galaxy: GalaxyDef;
  open: boolean;
  levels: Count;
  stars: Count;
}

export interface Statistics {
  /** Regular campaign levels (no shadow levels), and their stars. */
  levels: Count;
  stars: Count;
  /** Shadow levels solved. */
  moons: Count;
  /** Campaign levels solved for the first time in the log, and how many of them took no hint. */
  noHint: Count;
  /** Seconds spent on all campaign solves in the log, replays included. */
  seconds: number;
  /** Median seconds to solve a campaign level for the first time (null without any). */
  typical: number | null;
  /** The campaign levels that took longest to solve, longest first. */
  longest: { level: LevelDef; seconds: number }[];
  galaxies: GalaxyStatistics[];
  daily: {
    solved: number;
    /** Days in a row solved on the day itself: now, and the most ever. */
    streak: number;
    bestStreak: number;
    typical: number | null;
  };
}

/** How the days of the daily puzzles are named (see level/daily.ts, which is a layer above). */
export interface DailyDays {
  /** Today's key. */
  today: string;
  /** The level id of a day's puzzle: a fixed text followed by the key. */
  idOf(key: string): string;
  previous(key: string): string;
}

const LONGEST = 3;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** The longest run of consecutive days among these keys. */
export function longestRun(keys: Iterable<string>, previous: (key: string) => string): number {
  const days = new Set(keys);
  let best = 0;
  let run = 0;
  // In order, each day either carries on the run of the day before or starts a new one.
  for (const key of [...days].sort()) {
    run = days.has(previous(key)) ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}

export function statistics(progress: Progress, campaign: Campaign, days: DailyDays): Statistics {
  const { data } = progress;
  const prefix = days.idOf('');
  const count = (ids: string[]): Count => ({ got: ids.filter((id) => progress.level(id)).length, all: ids.length });
  const stars = (ids: string[]): Count => ({ got: progress.stars(ids), all: 3 * ids.length });
  const ids = campaign.worlds.flatMap(worldLevels);
  const shadows = campaign.worlds.flatMap((w) => w.shadow ?? []);

  // Solves from before the progress was last reset don't count.
  const since = data.playsFrom ? Date.parse(data.playsFrom) : -Infinity;
  const plays = data.plays.filter((p) => typeof p.level === 'string' && Number.isFinite(p.seconds) && p.seconds >= 0 && Date.parse(p.at) >= since);
  const firsts = plays.filter((p) => p.first);
  const isDaily = (p: PlayRecord) => p.level.startsWith(prefix);
  const campaignFirsts = firsts.flatMap((p) => {
    const level = campaign.ref(p.level)?.level;
    return level ? [{ level, seconds: p.seconds, hints: p.hints }] : [];
  });

  const solvedDays = Object.keys(data.levels).flatMap((id) => (id.startsWith(prefix) ? [id.slice(prefix.length)] : []));
  return {
    levels: count(ids),
    stars: stars(ids),
    moons: count(shadows),
    noHint: { got: campaignFirsts.filter((p) => !p.hints).length, all: campaignFirsts.length },
    seconds: plays.filter((p) => !isDaily(p)).reduce((n, p) => n + p.seconds, 0),
    typical: median(campaignFirsts.map((p) => p.seconds)),
    longest: [...campaignFirsts].sort((a, b) => b.seconds - a.seconds).slice(0, LONGEST).map(({ level, seconds }) => ({ level, seconds })),
    galaxies: campaign.galaxies.map((galaxy) => {
      const own = campaign.galaxyWorlds(galaxy).flatMap(worldLevels);
      return { galaxy, open: campaign.galaxyOpen(galaxy), levels: count(own), stars: stars(own) };
    }),
    daily: {
      solved: solvedDays.length,
      streak: progress.streak(days.today, days.idOf, days.previous),
      bestStreak: longestRun(solvedDays.filter((d) => !data.dailyLate.includes(d)), days.previous),
      typical: median(firsts.filter(isDaily).map((p) => p.seconds)),
    },
  };
}
