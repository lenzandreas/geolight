#!/usr/bin/env node
/**
 * Level-design command line (usage below). See docs/LEVEL-DESIGN.md.
 *
 * The game code is TypeScript bundled by Vite, so it is loaded through Vite here.
 */
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [cmd, target, ...rest] = process.argv.slice(2);
const flags = { place: [], turn: [], move: [] };
for (let i = 0; i < rest.length; i++) {
  const name = rest[i].replace(/^--/, '');
  if (name in flags) flags[name].push(rest[++i]);
  else if (name === 'ms' || name === 'per-room') flags[name] = rest[++i];
  else flags[name] = true;
}

const usage = `Usage:
  npm run level -- show  <id | file.json> [--solve] [--place type@x,y@angle]... [--turn id@angle]... [--move id@x,y]...
  npm run level -- check <id | file.json> [--deep]
  npm run level -- rooms <id | file.json> [--ms N] [--per-room K]   floor plan, plans and shortcuts of a level made of rooms (docs/ROOMS-GALAXY.md)
  npm run level -- pieces <world>      which pieces a world's levels may and must use
  npm run level -- list                worlds and their levels
Examples:
  npm run level -- show fork --solve
  npm run level -- show src/levels/mirror/my-level.json --place mirror@3,4@45 --place "filter:color=red@5,4@0"
  npm run level -- check src/levels/mirror/my-level.json`;

if (!cmd || cmd === 'help' || (cmd !== 'list' && !target)) {
  console.log(usage);
  process.exit(cmd ? 0 : 1);
}

const server = await createServer({ root, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, ws: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
let code = 0;
try {
  const { LEVELS, WORLDS, GALAXIES } = await server.ssrLoadModule('/src/levels/index.ts');
  const design = await server.ssrLoadModule('/src/level/design.ts');
  const { featuredPieces, knownPieces, worldLevels } = await server.ssrLoadModule('/src/level/worlds.ts');

  const load = () => {
    if (target.endsWith('.json')) {
      const file = resolve(process.cwd(), target);
      let raw;
      try {
        raw = JSON.parse(readFileSync(file, 'utf8'));
      } catch (e) {
        throw new Error(`Cannot read ${target}: ${e.message}`);
      }
      if (raw.id && raw.id !== basename(file, '.json')) throw new Error(`The file is called ${basename(file)} but its "id" is "${raw.id}". They must match.`);
      const inPack = dirname(file).startsWith(resolve(root, 'src/levels'));
      return { raw, world: inPack ? basename(dirname(file)) : undefined, taken: LEVELS.map((l) => l.id).filter((id) => id !== raw.id) };
    }
    const level = LEVELS.find((l) => l.id === target);
    if (!level) throw new Error(`No level with id "${target}". Give an id from \`npm run level -- list\` or a path ending in .json.`);
    return { raw: level, world: WORLDS.find((w) => worldLevels(w).includes(target) || w.shadow === target)?.id, taken: [] };
  };

  // A path that splits is shown as "a, b, [c, d | e, f]".
  const showPath = (path) => path.map((item) => (typeof item === 'string' ? item : `[${item.map(showPath).join(' | ')}]`)).join(', ');
  if (cmd === 'list') {
    for (const w of WORLDS) console.log(`${w.id}  (${w.object ? `new piece: ${w.object}` : `${w.parents.length > 1 ? 'combines ' + w.parents.join(' + ') : 'deepens ' + w.parents[0]}${w.extra ? `, extra piece: ${w.extra}` : ''}`})\n    ${showPath(w.levels)}${w.bonus?.length ? `; bonus: ${w.bonus.join(', ')}` : ''}`);
  } else if (cmd === 'pieces') {
    const w = WORLDS.find((x) => x.id === target);
    if (!w) throw new Error(`No world "${target}". Worlds: ${WORLDS.map((x) => x.id).join(', ')}`);
    const known = knownPieces(WORLDS, w);
    const edges = GALAXIES.find((g) => g.id === w.galaxy)?.edges;
    const must = featuredPieces(WORLDS, w);
    console.log(`World ${w.id}: ${must.length ? `every level MUST use ${must.join(' and ')}.` : 'every level may pick its pieces freely.'}${edges ? `\nEvery level MUST say "edges": "${edges}" (the galaxy's rule: the board edges are ${edges === 'wrap' ? 'wrapped: light leaving one side comes back in on the other' : 'mirrors'}).` : ''}\nIt MAY also use: ${[...known].join(', ')}.\nA divergingLens is {"type":"lens","params":{"f":-2}}. Lasers, bulbs, sun, rings, sensors, walls, slits, solar cells and gates are allowed everywhere.`);
  } else if (cmd === 'show') {
    const { raw } = load();
    const { parseLevel } = await server.ssrLoadModule('/src/level/validate.ts');
    console.log(design.describe(parseLevel(raw), { solve: !!flags.solve, place: flags.place, turn: flags.turn, move: flags.move }));
  } else if (cmd === 'check') {
    const { raw, world, taken } = load();
    const r = design.check(raw, { world, worlds: WORLDS, galaxies: GALAXIES, takenIds: taken, ms: flags.deep ? 120000 : 15000 });
    console.log(r.text);
    if (r.ok && world && !WORLDS.some((w) => worldLevels(w).includes(raw.id))) console.log(`\nNext: add "${raw.id}" to the "levels" list of world "${world}" in src/levels/worlds.json (ordered easy to hard), then run \`npm test\`.`);
    code = r.ok ? 0 : 2;
  } else if (cmd === 'rooms') {
    const { raw } = load();
    const { parseLevel } = await server.ssrLoadModule('/src/level/validate.ts');
    const rooms = await server.ssrLoadModule('/src/level/rooms.ts');
    console.log(rooms.roomReport(parseLevel(raw), Number(flags.ms) || 60000, Number(flags['per-room']) || 3));
  } else {
    console.log(usage);
    code = 1;
  }
} catch (e) {
  console.error(`Error: ${e.message}`);
  code = 1;
} finally {
  await server.close();
}
process.exit(code);
