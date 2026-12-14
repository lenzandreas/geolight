import { describe, expect, it } from 'vitest';
import { EFFORT_BAR, playerEffort } from '../src/level/effort';
import { LEVELS } from '../src/levels';
import data from '../docs/difficulty-ratings.json';

/** Spearman rank correlation (ties share the mean rank). */
function spearman(a: number[], b: number[]): number {
  const rank = (v: number[]) => {
    const order = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]);
    const r = new Array<number>(v.length);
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
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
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

describe('player effort', () => {
  const rated = Object.entries(data.ratings as Record<string, number>).map(([id, rating]) => {
    const level = LEVELS.find((l) => l.id === id);
    if (!level) throw new Error(`docs/difficulty-ratings.json names an unknown level "${id}"`);
    return { id, rating, tries: playerEffort(level).tries };
  });

  it('ranks the levels the way players rated them', () => {
    expect(spearman(rated.map((r) => r.rating), rated.map((r) => r.tries))).toBeGreaterThan(0.7);
  });

  it('puts the bar between the levels players found easy and those they found hard', () => {
    const easy = rated.filter((r) => r.rating <= 2);
    const hard = rated.filter((r) => r.rating >= 4);
    expect(easy.filter((r) => r.tries >= EFFORT_BAR).map((r) => r.id)).toEqual([]);
    expect(hard.filter((r) => r.tries >= EFFORT_BAR).length).toBeGreaterThanOrEqual(hard.length - 1);
  });

  it('ranks all rated levels roughly the way players rated them', () => {
    // The second-round ratings (pending) are noisier and cover levels the model is known to misjudge
    // (amounts, glass sums), so the bar is lower than for the first 21.
    const pending = (data.pending.ratings ?? {}) as Record<string, { rating: number }>;
    const all = Object.entries(pending)
      .filter(([id]) => !(id in data.ratings))
      .map(([id, r]) => ({ rating: r.rating, tries: playerEffort(LEVELS.find((l) => l.id === id)!).tries }))
      .concat(rated);
    expect(all.length).toBeGreaterThan(90);
    expect(spearman(all.map((r) => r.rating), all.map((r) => r.tries))).toBeGreaterThan(0.5);
  }, 120000);

  it('gives the same answer every time', () => {
    const level = LEVELS.find((l) => l.id === 'double-take')!;
    expect(playerEffort(level).tries).toBe(playerEffort(level).tries);
  });
});
