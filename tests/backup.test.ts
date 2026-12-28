import { describe, expect, it } from 'vitest';
import { registerBuiltins } from '../src/core/entities';
import { hasType } from '../src/core/registry';
import { makeBackup, readBackup, restoreBackup, type Backup, type Kept } from '../src/game/backup';
import { BoardSaves } from '../src/game/boardSaves';
import { OwnLevels } from '../src/game/ownLevels';
import { Progress, type PlayRecord } from '../src/game/progress';
import { dailyId } from '../src/level/daily';
import { LEVELS, WORLDS } from '../src/levels';
import { memoryStore } from './memoryStore';

if (!hasType('laser')) registerBuiltins();

function device() {
  const kv = memoryStore();
  const open = (): Kept => ({ progress: new Progress(kv), own: new OwnLevels(kv), boards: new BoardSaves(kv) });
  return { ...open(), reopen: open };
}
const file = (k: Kept) => JSON.stringify(makeBackup(k, WORLDS, LEVELS, new Date('2027-01-09T12:00:00Z')));
const restore = (k: Kept, text: string) => restoreBackup(k, readBackup(text) as Backup, dailyId);
const play = (level: string, at: string): PlayRecord => ({ level, at, seconds: 9, changes: 1, undos: 0, resets: 0, hints: 0, pieces: 1, stars: 3, first: true });
const board = (x: number) => ({ pieces: [{ slot: 'mirror', x, y: 1, angle: 0 }], hints: 0, ms: 5, startedAt: 1, changes: 1, undos: 0, resets: 0 });

describe('backup', () => {
  it('brings everything to a new device', () => {
    const a = device();
    a.progress.complete('around-the-corner', 3, 1);
    a.progress.logPlay(play('around-the-corner', '2027-01-01T10:00:00.000Z'));
    a.progress.rate('around-the-corner', 2);
    a.progress.markPageSeen('mirror');
    a.progress.markLate('2027-01-01');
    a.progress.updateSettings({ colourMarks: true, lang: 'de' });
    a.own.create('One');
    a.own.create('Two');
    a.boards.set('big', board(1));
    const b = device();
    restore(b, file(a));
    const { progress, own, boards } = b.reopen();
    expect(progress.data).toEqual(a.progress.data);
    expect(own.all()).toEqual(a.own.all());
    expect(boards.all()).toEqual(a.boards.all());
    // Once more changes nothing.
    restore(b, file(a));
    expect(file(b.reopen()) === file(a)).toBe(true);
    expect(b.own.all()).toHaveLength(2);
    expect(b.progress.data.plays).toHaveLength(1);
  });

  it('keeps the better of two devices', () => {
    const a = device();
    const b = device();
    a.progress.complete('x', 2, 5);
    a.progress.complete('only-a', 1, 1);
    b.progress.complete('x', 3, 6);
    a.progress.logPlay(play('only-a', '2027-01-03T10:00:00.000Z'));
    b.progress.logPlay(play('x', '2027-01-04T10:00:00.000Z'));
    a.progress.rate('x', 1, '2027-01-01T00:00:00.000Z');
    b.progress.rate('x', 4, '2027-01-02T00:00:00.000Z');
    // 5 January: late on a, on time on b. 6 January: late on both.
    for (const [k, late] of [[a, true], [b, false]] as const) {
      k.progress.complete(dailyId('2027-01-05'), 3, 1);
      if (late) k.progress.markLate('2027-01-05');
      k.progress.complete(dailyId('2027-01-06'), 3, 1);
      k.progress.markLate('2027-01-06');
    }
    a.progress.updateSettings({ quality: 'low' });
    restore(b, file(a));
    expect(b.progress.level('x')).toEqual({ stars: 3, bestPieces: 5 });
    expect(b.progress.level('only-a')).toBeTruthy();
    expect(b.progress.data.plays.map((p) => p.level)).toEqual(['only-a', 'x']);
    expect(b.progress.rating('x')!.rating).toBe(4);
    expect(b.progress.data.dailyLate).toEqual(['2027-01-06']);
    // This device is in use: it keeps its settings.
    expect(b.progress.data.settings.quality).toBe('high');
  });

  it('undoes a reset, statistics included', () => {
    const a = device();
    a.progress.complete('x', 3, 1);
    a.progress.logPlay(play('x', '2027-01-01T10:00:00.000Z'));
    const saved = file(a);
    a.progress.resetLevels();
    restore(a, saved);
    expect(a.progress.level('x')).toBeTruthy();
    expect(a.progress.data.playsFrom).toBeUndefined();
  });

  it('keeps both of an own level that has changed, and the later board', () => {
    const a = device();
    const draft = a.own.create('One');
    a.boards.merge({ p: { ...board(1), at: 10 }, q: { ...board(1), at: 30 } });
    const saved = file(a);
    a.own.save({ ...draft, name: 'Changed' });
    a.boards.merge({ p: { ...board(2), at: 20 }, q: { ...board(2), at: 20 } });
    for (let i = 0; i < 2; i++) restore(a, saved);
    expect(a.own.all().map((d) => d.name)).toEqual(['One', 'Changed']);
    expect(new Set(a.own.all().map((d) => d.id)).size).toBe(2);
    expect(a.boards.get('p')!.pieces[0].x).toBe(2);
    expect(a.boards.get('q')!.pieces[0].x).toBe(1);
  });

  it('says what is wrong with a file, and takes older exports', () => {
    const a = device();
    a.progress.complete('x', 3, 1);
    const good = JSON.parse(file(a));
    for (const text of ['', 'hello', 'null', '[]', '{}', file(a).slice(0, -5), JSON.stringify({ ...good, save: 3 })]) expect(readBackup(text)).toBe('broken');
    expect(readBackup(JSON.stringify({ ...good, version: 2 }))).toBe('newer');
    expect(readBackup(JSON.stringify({ ...good, save: { ...good.save, version: 2 } }))).toBe('newer');
    const { own: _, boards: __, ...old } = good;
    expect(readBackup(JSON.stringify(old))).toMatchObject({ own: [], boards: {}, whole: true });
    const damaged = readBackup(JSON.stringify({ ...good, own: [{ id: 7 }], boards: { z: { pieces: [null] } }, save: { ...good.save, levels: { ...good.save.levels, y: 'no' } } })) as Backup;
    expect(damaged.whole).toBe(false);
    expect(Object.keys(damaged.save.levels)).toEqual(['x']);
    expect(damaged.boards).toEqual({});
  });
});
