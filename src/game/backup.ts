/**
 * Everything the game keeps on a device, as one file: the player data (playtest.ts) with the own levels
 * and the boards left half done. Restoring adds a backup to what is there, so nothing is lost either way.
 */
import type { LevelDef } from '../level/schema';
import type { WorldDef } from '../level/worlds';
import { readBoards, type BoardSaves, type SavedBoards } from './boardSaves';
import { readDraft, type Draft } from './draft';
import type { OwnLevels } from './ownLevels';
import { exportPlayerData, PLAYER_DATA, type PlayerDataExport } from './playtest';
import { readSave, type Progress, type SaveData } from './progress';

/** The stores a backup is made of. */
export interface Kept {
  progress: Progress;
  own: OwnLevels;
  boards: BoardSaves;
}

export interface BackupFile extends PlayerDataExport {
  own: Draft[];
  boards: SavedBoards;
}

export function makeBackup({ progress, own, boards }: Kept, worlds: WorldDef[], levels: LevelDef[], now = new Date()): BackupFile {
  return { ...exportPlayerData(progress, worlds, levels, now), own: own.all().reverse(), boards: boards.all() };
}

/** A backup that has been read and can be restored. */
export interface Backup {
  /** When it was made, if it says so. */
  at: Date | null;
  save: SaveData;
  own: Draft[];
  boards: SavedBoards;
  /** False if parts of it were damaged and are left out. */
  whole: boolean;
}

const VERSION = 1;

/** The backup in a text, or why there is none: it isn't one (or is cut off), or a later version of the game made it. */
export function readBackup(text: string): Backup | 'broken' | 'newer' {
  let file: Partial<Record<keyof BackupFile, unknown>>;
  try {
    file = JSON.parse(text.replace(/^\ufeff/, '')) as typeof file;
  } catch {
    return 'broken';
  }
  if (!file || file.format !== PLAYER_DATA) return 'broken';
  if ((file.version as number) > VERSION || (file.save as { version?: number } | null)?.version! > VERSION) return 'newer';
  const { data, whole, readable } = readSave(file.save);
  if (!readable) return 'broken';
  // Files from before own levels were part of them have neither of these.
  const drafts = Array.isArray(file.own) ? file.own : [];
  const own = drafts.map(readDraft).filter((d): d is Draft => d !== null);
  const at = new Date(file.exportedAt as string);
  return { at: Number.isFinite(at.getTime()) ? at : null, save: data, own, boards: readBoards(file.boards), whole: whole && own.length === drafts.length };
}

/** Add a backup to what this device has. `dailyId`: the level id of a day's puzzle. */
export function restoreBackup({ progress, own, boards }: Kept, backup: Backup, dailyId: (day: string) => string): void {
  progress.merge(backup.save, dailyId);
  own.merge(backup.own);
  boards.merge(backup.boards);
}
