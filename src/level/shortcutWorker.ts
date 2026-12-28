/** Web worker for the level editor: a level in, a shortcut out (see shortcut.ts). */
import { registerBuiltins } from '../core/entities';
import type { LevelDef } from './schema';
import { findShortcut } from './shortcut';

registerBuiltins();

self.onmessage = (e: MessageEvent<{ level: LevelDef; ms: number }>) => self.postMessage(findShortcut(e.data.level, e.data.ms));
