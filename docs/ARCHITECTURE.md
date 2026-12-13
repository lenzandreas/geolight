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

- **Entity** `{ id, type, x, y, angle, params }`; behaviour comes from its registered **EntityType**: `surfaces`, `emit` (sources), `field` (black holes, hot plates), `isOpen` (gates), `glowFrom` (glow stones), `status` (targets), plus `category`, `defaults`, `symmetry`, `turnStep`, `footprint`. A new piece is a new type, a drawer and an i18n name; nothing else checks type names.
- **Interaction** (`interactions.ts`): what a surface does to a ray: absorb, mirror, splitter, filter, dichroic, thinOptic (paraxial lens / curved mirror), refract (Snell, total internal reflection, per-channel dispersion), polarize (Malus), grating, diffuse, receiver.
- **Light** is power per R/G/B channel plus an optional polarization axis. Prisms and gratings split rays per channel. A ray hitting the exact end of a face is traced as two half rays shifted to either side.
- **Tracer** (`tracer.ts`): iterative (stack), limited by depth, minimum power and segment count. Inside fields light moves in short steps and turns after each (gravity: `rs·b/r³` per unit, summing to `2·rs/b`; warm air: a constant turn per cell). Board edges absorb, or with `"edges": "mirror"` reflect half (`EDGE_REFLECTANCE`), or with `"edges": "wrap"` pass half on from the opposite side (`WRAP_TRANSMITTANCE`; the board is a torus). Gates: trace with all shut, open the powered ones, repeat until stable (opening only adds light, so this ends). Glow stones: each pass lights every stone with the light it caught in the pass before (passed in as its `glow` parameter), until the glow settles. Diffuse light passes round receivers (rings, sensors, stones), each taking its share of what the nearer ones left.
- **Targets** (`targets.ts`) turn received light into a `TargetStatus`; **rules** (`rules.ts`) turn statuses into a win via registered goals (`allTargets`, `anyTargets`). A screen's pixels report as `<id>#<i>` and count as one target.

## Levels (`src/level`, `src/levels`)

Versioned JSON (`schema: 1`, format in `LEVELS.md`), validated by `parseLevel`; migrations go there. `worlds.json` is the world tree, `galaxies.json` groups worlds into galaxies, each with its place on the universe map (Beams: lasers, Glow: diffuse light, Echo: mirrored edges, Loop: wrapped edges). Shadow levels (screens) are named by a world's `shadow` and never drive progression.

- **Solver** (`solver.ts`): exhaustive search over placements the light touches, each set once, with a last-piece bound; `hunt` trades proof for reach.
- **Design tools** (`design.ts`, `npm run level`): text picture of a board and a `check` that rates a level (`LEVEL-DESIGN.md`).
- **Effort** (`effort.ts`): a simulated player's tries (`DIFFICULTY.md`).
- **Daily** (`daily.ts`): a date-seeded generator; every candidate is verified with the solver.

Tests use the solver to check that every level is unsolved at start, wins with 3 stars from its solution, and can't be won with one piece.

## Game (`src/game`)

- **Session**: headless state of one attempt: pieces, tray, snapshot undo/redo, hints from the reference solution, stars. UI, solver and tests share it.
- **Campaign**: progression over "is this level solved?": a world is lit after `UNLOCK_AFTER` (4) solves, opens when its parents are lit; a galaxy only groups worlds and counts as open once one of its worlds is; at most `OPEN_LEVELS` (2) unsolved levels are open per world.
- **Progress**: the save, behind `KeyValueStore` (localStorage now).

## Rendering and UI

- Canvas with DPR capped at 2 (1.25 on low quality). The background layer redraws on resize, the beam layer only when the trace changes; a `requestAnimationFrame` loop runs only while something animates, so an idle board costs nothing.
- Beams are batched into `Path2D`s by colour; bloom is drawn at 1/5 resolution and blurred. Diffuse light accumulates in a float buffer and is tone-mapped once.
- While nothing turns or is dragged, the game screen reuses the session's trace.
- `drawers.ts` holds one drawer per entity type, each saying whether it draws under the light (walls, gates) or over it; `theme.ts` holds board and interface colours (a piece's own artwork keeps its colours in its drawer).
- Portrait screens rotate the board 90°; input uses the same view transform.
- Screens are plain DOM/SVG: the universe, one map of every galaxy seen up close (world cards) or from afar (dots), with a camera move between the two (`universeGeometry.ts` places the galaxies, `skyGeometry.ts` routes trails around worlds, both tested). The move keeps the browser's work small: while it runs, a screen-sized canvas paints the far drawing at the camera's zoom each frame (`farCanvas.ts`; zooming the SVG instead made phones redraw it at each new size), the cards fade in where they already are, both views share one still star sky, and the galaxies' clouds are a background picture rather than a canvas, so the near view stays a single layer to fade. Both views and headers stay drawn (the one not in use is transparent), and the move changes no class and no `inert` on the screen, since either makes the browser redraw the whole near map just as it starts; world constellation, notebook (one page per piece, its scene drawn by the real tracer).
- Audio is synthesised (Web Audio): each lit ring holds a pentatonic note (`harmony.ts`). Strings in `i18n/en.ts` and `de.ts` (`en` is the fallback).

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

Portals/fibres, timed mirrors, a level editor with share codes, richer daily puzzles, colour-blind patterns, a light theme, tracing in a Web Worker, a WebGL renderer.
