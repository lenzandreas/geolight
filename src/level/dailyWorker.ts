/** Web worker that makes daily puzzles, so that the search doesn't hold up the screen: a day's key in, its level out. */
import { registerBuiltins } from '../core/entities';
import { generateDaily } from './daily';

registerBuiltins();

self.onmessage = (e: MessageEvent<string>) => self.postMessage(generateDaily(e.data));
