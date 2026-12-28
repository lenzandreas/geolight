# Architecture

Geolight is a TypeScript web app (Vite, Canvas 2D, no engine) shipped as an offline-capable PWA. Store builds can wrap `dist/` with Capacitor or Tauri; platform code sits behind `src/platform/`.

## Layers

```
  ui/      screens, input, HUD (DOM)
  render/  Canvas 2D        audio/        i18n/
  level/   solver · design tools · effort · daily   (use game/Session)
  game/    Session (placement, undo, hints), Campaign, Progress
  level/   schema · validate · worlds               (data only)
  core/    optics: tracer, interactions, entities, targets, rules
```

Each layer uses only the layers below it. `level/` holds both the level data (below `game/`) and the tools that drive a `Session` (above it). Everything except `ui/`, `render/` and `audio/` is DOM-free and runs in tests and Node scripts.

## Optics engine (`src/core`)

- **Entity** `{ id, type, x, y, angle, params }`; behaviour comes from its registered **EntityType**: `surfaces`, `emit` (sources), `field` (black holes, hot plates), `isOpen` (gates), `glowFrom` (glow stones), `status` (targets), plus `category`, `defaults`, `symmetry`, `turnStep`, `footprint`. A new piece is a new type, a drawer and an i18n name; the engine checks no type names.
- **Interaction** (`interactions.ts`): what a surface does to a ray: absorb, mirror, splitter, filter, dichroic, thinOptic (paraxial lens / curved mirror), refract (Snell, total internal reflection, per-channel dispersion), polarize (Malus), grating, diffuse, receiver.
- **Light** is power per R/G/B channel plus an optional polarization axis. Prisms and gratings split rays per channel. A ray hitting the exact end of a face is traced as two half rays shifted to either side.
- **Tracer** (`tracer.ts`): iterative (stack), limited by depth, minimum power and segment count. Inside fields light moves in short steps and turns after each (gravity: `rs·b/r³` per unit, summing to `2·rs/b`; warm air: a constant turn per cell). Board edges absorb, or with `"edges": "mirror"` reflect half (`EDGE_REFLECTANCE`), or with `"edges": "wrap"` pass half on from the opposite side (`WRAP_TRANSMITTANCE`; the board is a torus). With `dayNight` the day and the night are traced apart and merged into one result (so searches see all the light); `phases` keeps each half, and `evaluate` judges targets per half. Gates: trace with all shut, open the powered ones, repeat until stable (opening only adds light, so this ends). Glow stones: each pass lights every stone with the light it caught in the pass before (passed in as its `glow` parameter), until the glow settles. Diffuse light passes round receivers (rings, sensors, stones), each taking its share of what the nearer ones left.
- **Targets** (`targets.ts`) turn received light into a `TargetStatus`; **rules** (`rules.ts`) turn statuses into a win via registered goals (`allTargets`, `anyTargets`). A screen's pixels report as `<id>#<i>` and count as one target.

## Levels (`src/level`, `src/levels`)

Versioned JSON (`schema: 1`, format in `LEVELS.md`), validated by `parseLevel`; migrations go there. `worlds.json` is the world tree, `galaxies.json` groups worlds into galaxies, each with its place on the universe map. Shadow levels (screens) are named by a world's `shadow` and never drive progression.

- **Solver** (`solver.ts`): exhaustive search over placements the light touches, each set once, with a last-piece bound; `hunt` trades proof for reach.
- **Shared search parts** (`search.ts`): the trace and time budget, trying a piece on a set of cells, and following light from placed pieces; used by the solver and the rooms search (`rooms.ts`).
- **Design tools** (`design.ts`, `npm run level`): text picture of a board and a `check` that rates a level (`LEVEL-DESIGN.md`).
- **Effort** (`effort.ts`): a simulated player's tries (`DIFFICULTY.md`).
- **Daily** (`daily.ts`): a date-seeded generator. It builds the solved board by following the traced light, piece by piece, and takes it apart again. Each weekday has its piece and a target difficulty (`WEEK`); every candidate is verified with the solver, and of a few good ones the day keeps the one whose player effort fits best. Changing the generator changes the puzzles of past days too, which players can open from the archive (`ui/archiveScreen.ts`, from `FIRST_DAY` on). A puzzle solved after its day is noted in the save (`dailyLate`) and doesn't count towards the streak. The game makes puzzles in a web worker (`dailyWorker.ts`, asked by `ui/dailyLoader.ts`, today's as soon as the menu shows), and on the page itself where workers fail. Until it is there, `ui/waitingScreen.ts` shows the play screen with an empty board of the day's size.

## Game (`src/game`)

- **Session**: headless state of one attempt: pieces, tray, snapshot undo/redo, hints from the reference solution, stars. UI, solver and tests share it.
- **Campaign**: progression over "is this level solved?": a world is lit after `UNLOCK_AFTER` (4) solves, opens when its parents are lit; a galaxy only groups worlds and counts as open once one of its worlds is; inside a world the first level (the start of its constellation) is open, and any other once a level joined to it by a line of the constellation is solved (`levelNeighbours`).
- **Progress**: the save, behind `KeyValueStore` (localStorage; what it refuses is held in memory). Damaged parts of a save are left out, and a save that can't be read in full is kept under `geolight.save.backup`.
- **Statistics** (`statistics.ts`): what the statistics page shows, counted from the save. Resetting the progress keeps the play log for playtests; `playsFrom` marks where the statistics start again.
- **Own levels** (`draft.ts`, `editorSession.ts`, `ownLevels.ts`): a draft is the solved board, each piece with the role it will have (placed by the player, turned by them, or fixed). `buildLevel` takes it apart into an ordinary level, so whatever is lit can be solved; `problemOf` says what keeps it from being played. `readDraft` lets in only what the editor could have made. Kept apart from the main save, and playing one records nothing. `level/shortcut.ts` looks for a solution with fewer pieces, in a web worker with a time limit; finding none is no proof. `levelCode.ts` turns a draft into a code of letters and digits that holds the whole level, so sharing needs no server or address; codes of released versions must stay readable, so its tables only grow at the end. A draft that came as a code is `received`: its solution stays hidden until the player opens it in the editor.
- **Backup** (`backup.ts`): all three stores (progress, own levels, board saves) in one file, which is also the playtest export. Restoring merges it in: the better result per level, both own levels where they differ, the later board. A new store belongs in it too.
- **Board saves** (`boardSaves.ts`): rooms levels left half done (`ROOMS-GALAXY.md`).

## Rendering and UI

- Canvas with DPR capped at 2 (1.25 on low quality), as three stacked layers: the base (board, walls, gates; redrawn when they change), the light (when the trace changes) and the pieces. A `requestAnimationFrame` loop runs only while something animates, so an idle board costs nothing. Pieces that move by themselves (a glow that breathes, a black hole) keep it going for 2.5 s after a change; the renderer knows them by their drawers asking for the time (`DrawContext.time()`). While the camera pans or zooms, the lower two layers are moved by a CSS transform and redrawn once it rests. What such a move uncovers is filled from one more canvas underneath, a picture of the whole board that exists only while the view is zoomed in and is redrawn at a quiet moment when the board changes. Copying from it onto the top canvas instead is much slower where canvases are drawn on the CPU.
- Repainting the light is the dearest part of a frame. While it changes (a piece turns or is dragged) dense screens get it at half the resolution, but at least one canvas pixel per CSS pixel, and sharp again once it rests. The cell highlight and the tile of a dragged piece are drawn with the pieces, so that the base need not be redrawn for each cell.
- Beams are batched into `Path2D`s by colour; bloom is drawn at 1/5 resolution and blurred. Diffuse light accumulates in a float buffer and is tone-mapped once.
- The play screen (`gameScreen.ts`) connects its parts, which are in `ui/play/`: `camera.ts` (zoom, pan, rooms), `gestures.ts` (pointer and touch), `keys.ts`, `tray.ts`, `display.ts` (what is on screen while it eases after the session), `winCard.ts`, `phaseSwitch.ts` and `toast.ts`. Pointer and keyboard act through `BoardControl` (`control.ts`). `tests/ui` drives the screen in a real browser.
- While nothing turns or is dragged, the game screen reuses the session's trace.
- `drawers.ts` holds one drawer per entity type, each saying whether it draws under the light (walls, gates) or over it; `theme.ts` holds board and interface colours (a piece's own artwork keeps its colours in its drawer).
- Colour marks (`colourMarks.ts`, a setting): one shape per colour of light, drawn by the drawers on whatever has a colour and by the renderer along coloured beams, always upright. Glow (lamps, sunlight, frosted glass) has none, only the pieces in it. A new piece with a colour should call `drawColourMark`.
- Portrait screens rotate the board 90°; input uses the same view transform.
- Screens are plain DOM/SVG: the universe (every galaxy on one map, painted on one canvas through one camera: world cards up close (`nearLayer.ts`), dots from afar (`farLayer.ts`), one seamless zoom between them; clicks are found on the canvas, and hidden buttons serve the keyboard and screen readers; see the header of `universeScreen.ts`), a world's constellation (its picture from `skies.json`, undistorted, shown whole in a pane that zooms and moves (`zoomPane.ts`), with each level's name on one of eight sides of its star, clear of the other stars, names and lines, by `placeLabels` in `constellation.ts`, and a solved level's stars inside its dot; the card on the map draws the same picture, with the stars collected in the world under its name), the notebook (two tabs: one page per piece and one per galaxy, each with a scene drawn by the real tracer) and settings. `universeGeometry.ts` places the galaxies and `skyGeometry.ts` routes trails around worlds; both are tested.
- Audio is synthesised (Web Audio): each lit ring holds a pentatonic note (`harmony.ts`). Strings in `i18n/en.ts` and `de.ts` (`en` is the fallback).

## Offline (`src/platform/sw.js`)

The build writes the service worker's file list and a version hashed from the files' contents (`vite.config.ts`). Each build has its own cache, filled once on install and never changed, so the files in it always belong together; a new build takes over once its cache is complete.

## Extension points

| To add… | Do this |
| --- | --- |
| a piece | register an `EntityType` in `core/entities`, a drawer in `render/drawers.ts` (layer `'base'` to draw it under the light, like walls), a name in `i18n`; `tests/pieces.test.ts` checks the drawer and the name |
| a target kind | give its type a `status` (see `core/targets.ts`) |
| new physics | an `Interaction` in `core/interactions.ts` |
| a win condition | `registerGoal('name', rule)`, then `"goal": { "type": "name" }` in a level |
| a level / world | `LEVELS.md` and `LEVEL-DESIGN.md` |
| a language | `i18n/<lang>.ts`, registered in `LANGUAGES` |
| a theme | another `Theme` object |

## Roadmap ideas

Timed mirrors, a light theme, tracing in a Web Worker, a full WebGL renderer.
