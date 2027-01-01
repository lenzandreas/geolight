# Architecture

TypeScript web app (Vite, Canvas 2D, no engine), shipped as an offline PWA. Details are in the file headers; this page holds the structure and the decisions behind it.

## Layers

```
  ui/      screens, input (DOM)     notebook/  pages and their scenes
  render/  Canvas 2D                audio/     i18n/
  level/   solver, design tools, effort, rooms, daily   (drive a Session)
  game/    session, campaign, progress, own levels, backup
  level/   schema, validate, worlds                     (data only)
  core/    optics: tracer, interactions, entities, targets, rules
```

Each layer uses only those below it. Everything except `ui/`, `render/` and `audio/` is DOM-free and runs in tests and scripts. `platform/` holds storage and the service worker; the levels are in `levels/`.

## Optics (`core/`)

- Everything on the board is an **Entity**; what it does comes from its registered **EntityType**. The engine checks no type names.
- **Light** is power per R/G/B channel plus an optional polarization axis.
- The **tracer** is a pure function: board in, segments and received light out. Gates and glow stones are solved by tracing again until nothing changes. Day and night are traced apart and merged, over and over where a sunstone carries light from the night into the next day; `phases` keeps each half.
- **Diffuse light** is made of tubes, not lines (`Ray.tube`), so amounts don't depend on the number of rays.
- **Targets** turn received light into a status, **rules** turn statuses into a win.

## Levels and game

- `Session` is the headless state of one attempt (pieces, tray, undo, hints, stars), shared by UI, solver and tests.
- `Campaign` derives what is open from "is this level solved?" alone; nothing about unlocking is saved.
- `Progress` is the save (localStorage). Damaged parts are dropped, and a save that can't be read in full is kept under `geolight.save.backup`. Own levels and board saves are stores of their own. **A new store belongs in `backup.ts` too.**
- **Daily puzzles** are generated from the date in a web worker. Changing the generator changes past days too, which stay playable from the archive.
- **Own levels** are drafts of the solved board, which `buildLevel` takes apart, so whatever is lit can be solved. Shared level codes must stay readable for ever (`levelCode.ts`).

## Rendering and UI

- An idle board costs nothing: frames run only while something changes or for 2.5 s after it. The board is three stacked canvases (base, light, pieces), each redrawn only when it changes; see `renderer.ts` for why.
- `render/renderer.ts` only decides what to redraw when. `board.ts` draws the base, `light.ts` the light (with `sunlight.ts` and `glow.ts`), `drawers.ts` the pieces, `overlay.ts` what the play screen shows round them.
- The base is a list of items, each with a key that holds everything its look depends on; a key that changes redraws it.
- `ui/play/boardScreen.ts` is the board, tray, input and frame loop; the play screen (`gameScreen.ts`) and the editor (`edit/editorScreen.ts`) extend it. Pointer and keyboard act through `BoardControl`.
- A tap on a source or target shows bars for its light (`ui/play/lightCard.ts`), with the axis chosen per level (`game/lightBars.ts`). Beams never show their power: working that out is the puzzle.
- Portrait screens turn the board by 90°; input uses the same view transform.
- The universe map is one canvas through one camera, because DOM cards are too slow to zoom on phones (`universeScreen.ts`). Other screens are plain DOM and SVG.
- The service worker's file list and version come from the build (`vite.config.ts`); each build has its own cache, filled completely before it takes over.

## Extension points

| To add… | Do this |
| --- | --- |
| a piece | an `EntityType` in `core/entities`, a drawer in `render/drawers.ts` (call `drawColourMark` if it has a colour), a name in `i18n`; for the tray also `PIECES` in `level/worlds.ts` |
| a target kind | give its type a `status` (`core/targets.ts`), and a symbol in `render/drawers.ts` for the other half of a day/night board |
| new physics | an `Interaction` in `core/interactions.ts` |
| a win condition | `registerGoal('name', rule)`, then `"goal": { "type": "name" }` in a level |
| a level or world | [LEVELS.md](LEVELS.md), [LEVEL-DESIGN.md](LEVEL-DESIGN.md) |
| a language | `i18n/<lang>.ts`, registered in `LANGUAGES` |
