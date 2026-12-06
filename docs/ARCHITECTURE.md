# Architecture

## Platform choice

Geolight is a **TypeScript web app** (Vite and Canvas 2D, no game engine), shipped as a **progressive web app**.

- **Reach:** it runs in any modern browser on desktop, tablet and phone, can be installed to the home screen, and plays offline. Sharing it takes one link.
- **Size and battery:** the production JS is about 90 KB gzipped. The renderer draws only when something changes, so an idle board uses no CPU or GPU.
- **Store builds later without a rewrite:** wrap `dist/` with **Capacitor** (iOS/Android) or **Tauri** (Windows/macOS/Linux). Platform-specific code is kept behind small adapters (`src/platform/`).

## Layers

```
          ┌──────────────────────────────────────────────┐
  ui/     │ screens, input, HUD, settings      (DOM)     │
          ├───────────────┬──────────────┬───────────────┤
  render/ │ Canvas 2D     │ audio/       │ i18n/         │
          ├───────────────┴──────────────┴───────────────┤
  game/   │ Session (placement, undo, hints), Progress    │
          ├──────────────────────────────────────────────┤
  level/  │ schema · validation · solver                  │
          ├──────────────────────────────────────────────┤
  core/   │ optics engine: tracer, interactions, types,   │
          │ rules           (pure TS, no DOM)             │
          └──────────────────────────────────────────────┘
```

Each layer depends only on the layers below it. `core`, `level` and `game` never touch the DOM, so they run in tests, in Node scripts (solver, level tools) and could run in a Web Worker.

### Optics engine (`src/core`)

- **Entity:** everything on the board (`{ id, type, x, y, angle, params }`). Its behaviour comes from an **EntityType** in a registry. A type contributes:
  - `surfaces(e)`: segments or circles with an *interaction* function,
  - `emit(e)` (sources only): initial rays,
  - `field(e)` (black holes, hot plates): a gravity field or a patch of warm air that bends passing light,
  - `isOpen(e, powered)` (gates): switchable structures that drop their surfaces while open,
  - metadata: category, defaults, rotational `symmetry`, `footprint`.
- **Interaction:** what happens when a ray hits a surface: `absorb`, `mirror`, `splitter`, `filter`, `dichroic` (a mirror for some channels, clear glass for the rest), `thinOptic` (an ideal lens or curved mirror, using the paraxial `slope −= h/f`), `refract` (Snell's law with total internal reflection and per-channel dispersion), `polarize` (Malus's law), `grating` (the grating equation per colour, with each channel standing for one wavelength), `receiver` (targets). New physics means writing a new interaction.
- **Light** is power per R/G/B channel plus an optional polarization axis. Filters multiply channels; polarizers apply Malus's law and set the axis; other optics keep it. The tracer also records each packet a receiver absorbs, so targets can ask for a polarization. Prisms split multi-channel rays into one ray per channel. A ray that runs exactly into the end of a face (a prism's tip, a mirror's edge, the rim of a screen pixel) stands for a beam that the end cuts in two: the tracer follows each half as a ray shifted a hair to its side, so each meets whatever lies there (a face, the next face, or nothing) through the ordinary interactions. The tracer is iterative (a stack, no recursion) and limited by depth, minimum power and segment count, so mirror loops can't hang it.
- **Gravity:** inside a field's reach, light moves in short straight steps (a tenth of its distance to the centre) and turns after each one, so beams curve smoothly and still interact with everything they pass. Each step turns the ray by `rs·b/r³` per unit length, which over a straight pass adds up to the general-relativity deflection `2·rs/b`; on close passes the bent path dips closer and turns further, as in reality. Light that comes within the shadow (2.6·rs) is swallowed.
- **Board edges:** `TraceOptions.edges` says what the border does: swallow light (the default) or reflect it like a mirror that keeps `EDGE_REFLECTANCE` (half) of it, so stray light fades and players can count bounces. A level sets it with `"edges": "mirror"`, and `boardOf(level)` turns a level into trace options for every caller (session, game screen, solver, design tools). The renderer draws a mirrored border as a silvered frame.
- **Warm air:** a hot plate contributes a second kind of field, a rectangle in front of it in which a ray turns towards the plate's facing direction at a constant rate per cell travelled along the plate. The tracer walks it in steps of 0.05 cells with the same loop it uses for gravity, stopping exactly at the rectangle's edge, so a full pass gives 15° to within a hundredth of a degree. A type can also set `turnStep` to turn in coarser steps than the level's rotation step; the hot plate uses 90°, which keeps its effect exact and its puzzles readable.
- **Gates:** the tracer starts with every gate shut, traces, opens the gates whose photocells are powered and traces again until nothing changes. Opening a gate only adds light, so this ends after at most one extra trace per gate and gives the one consistent state.
- **Rules** (`rules.ts`) turn received light into target status and a win. Goals are registered by name (`allTargets`, `anyTargets`), so new modes plug in.

### Levels (`src/level`, `src/levels`)

Levels are versioned JSON (`schema: 1`). Each one lists entities with lock modes (`fixed`, `rotate`, `free`), a tray inventory, an optional goal and a reference **solution**. `parseLevel` validates files and is where migrations go when the schema grows.

The **solver** searches placements exhaustively, but only where the light goes and only placements the light touches; each set of placements is visited once. Its **hunt** mode gives up exhaustiveness to reach bigger trays (see `docs/LEVELS.md`). `design.ts` builds the level-design tools on it: a text picture of a board and a check that rates a level and says what to change (`npm run level`). Tests use the solver to check that:

1. every level is unsolved at the start,
2. its reference solution wins with 3 stars,
3. multi-piece levels can't be cheesed with a single piece.

### Screens and shadow levels

A `screen` is a target made of pixels. Each pixel is its own receiving surface and reports under its own id (`<screen id>#<index>`), so no tracer change was needed. `screenStatus` in `rules.ts` compares what each pixel received, colour by colour, with the letter of its `pattern`; the screen's `TargetStatus` carries the per-pixel result for the renderer, and counts as one target for the win rule, the solver and hints. Shadow levels are ordinary level files that a world names in its `shadow` field. `Campaign` keeps them out of everything that drives progression (`solvedCount`, `worldOpen`, `next`) and only answers `shadowOpen` and `moon` for them.

### Worlds and progression (`src/level/worlds.ts`, `src/game/campaign.ts`)

Worlds form a tree defined in `src/levels/worlds.json`. Each world introduces one piece (or, with several parents, combines theirs) and lists its levels in order. Worlds are grouped into galaxies (`src/levels/galaxies.json`), each a star map of its own with one idea that sets it apart: *Beams* (laser light), *Glow* (diffuse light from bulbs and sunlight) and *Echo* (the board's border is a mirror that keeps half the light at each bounce; see `edges` in the tracer). `Campaign` holds the progression rules over "is this level solved?", independent of storage and UI:

- a world is *lit* once it is open and has 4 levels solved (`UNLOCK_AFTER`),
- a world opens once its galaxy is open and each parent world is lit; parents may sit in an earlier galaxy (Gathering Light opens from Forks), so every piece is still learned before it is used,
- a galaxy opens once enough worlds of the galaxy before it are lit (`opens` in `galaxies.json`: Glow after 6 Beams worlds),
- inside an open world, at most 2 unsolved levels are open at once (`OPEN_LEVELS`), so one level can be skipped,
- `next()` suggests the next level, preferring the current world.

Above the star maps sits the galaxy overview (`src/ui/overviewScreen.ts`, geometry in `src/ui/galaxyGeometry.ts`): every galaxy as a small glowing cluster of its own worlds at their map positions (gold once lit, blue-white while open, dim while locked) in a haze of its `colour`, placed at its `sky` position (read sideways on tall screens, so the galaxies stack), with the links between galaxies drawn from the exact worlds that connect them. Clicking a galaxy zooms into its star map; the back button and the "Galaxies" button on a star map zoom out again, and back on the overview leads to the menu. The menu's "Star map" still opens the current galaxy directly.

The star map (`src/ui/mapScreens.ts`) shows one galaxy at a time. A link to a world in another galaxy is drawn as a short trail that leaves its world into free sky and fades out, ending in a quiet label (the worlds at the other end, "from Beams" or "to Glow"); `galaxyLinks` in `worlds.ts` groups them per world and galaxy, and the label leads to the overview. Each galaxy's sky is a 2D sky the player pans in both directions (drag with a mouse, swipe on touch). Each world sits at the hand-placed `map` position from `worlds.json`, and winding dotted trails lead from every parent to its children; a trail lights up once its world has a solved level. `src/ui/skyGeometry.ts` computes the card positions and the trails without touching the DOM: each trail is a cubic curve that prefers a gentle S and bends further, or into an arc, only where it would pass over or near a world it does not connect (a test keeps every trail clear of every other world, per galaxy, on wide and narrow screens, and every exit's trail and label clear of worlds and other labels). Behind it, `src/ui/skyBackground.ts` paints nebulae, a Milky Way band and a star field once onto a canvas; a few stars twinkle for the first minute and then rest, so the map idles at zero CPU, and each world card glows by its state (blue-white open, gold complete, dark locked). The map opens on the galaxy of the world last visited and centred on that world, or else on the latest open galaxy and its furthest open world with levels left. Inside a world, `skyLayout` (`src/ui/constellation.ts`) snakes the level stars through a grid sized to the screen (no overlapping labels, lines never cross), with a stable per-world wobble so it still looks like a constellation.

### Daily puzzle (`src/level/daily.ts`)

A seeded generator turns the date into a level. It walks a laser path with right-angle turns, puts a mirror at each turn and a sink at the end, then hides the mirrors in the tray (or bolts some down at a wrong angle). Depending on the weekday it also adds sensors, splitters with a second sink, decoy pieces and walls. Every candidate is verified (unsolved at the start, solved by its own path, no one-piece shortcut) before it is used, and the same date always produces the same puzzle.

### Session (`src/game/session.ts`)

This is the headless state of one attempt: pieces, tray counts, snapshot undo/redo, hints derived from the reference solution, and star scoring. The UI, the solver and the tests all drive the same API.

### Light as music (`src/audio`)

`harmony.ts` is pure logic: it gives every ring a pitch on a two-octave pentatonic ladder (by colour, red lowest and blue highest; rings of one colour spread into fifths and octaves) and a level (full once the ring is lit, a faint hum while it fills). The game screen passes the result to `sound.sustain()` on every drawn frame, using the same smoothed meters the rings are drawn with, so a note swells as a beam sweeps across its ring. The sound engine only touches the audio graph when a level changes, waits for the first user gesture before it starts, tears silent notes down after a few seconds, and lets all notes fade after 45 seconds without a change or while the tab is hidden.

### Notebook (`src/notebook`, `src/ui/notebookScreen.ts`)

`pages.ts` holds one page per introduced piece: a one-line law, a text, a real-world note (all in English and German) and a small scene. The page's drawing is that scene traced and drawn once by the normal tracer and renderer, so it cannot disagree with the game. A page is readable once the world that introduces its piece is open; the pages a player has opened are stored in the save (`notebookSeen`). A test checks that every introduced piece has exactly one page and that every ring in a scene is lit.

### Rendering (`src/render`)

- Canvas 2D with the device pixel ratio capped at 2 (1.25 on "low" quality).
- **Cached layers:** the board background is redrawn only on resize. The beam layer is redrawn only when the traced light changes.
- **Beams:** segments are batched into a handful of `Path2D`s by colour and brightness. The bloom comes from strokes drawn into a 1/5-resolution canvas, upscaled with a light blur so the halos fade out smoothly. This happens only when the light changes and costs almost nothing.
- **Diffuse light:** hundreds of weak rays are added up in a floating-point buffer at glow resolution (each ray deposits its power along its length), smeared to the ray width and mapped to pixels once with a soft curve. Where rays crowd together (near a bulb, at a focus) they really do get brighter, and since nothing is rounded per ray there are no spikes, stripes or moiré.
- **On-demand frames:** a `requestAnimationFrame` loop runs only while something animates (rotation tweens, meters filling, the win celebration) and then stops.
- Portrait screens get the board rotated by 90°, so cells stay large on phones. Input goes through the same view transform.
- Visuals live in `drawers.ts`, keyed by entity type and separate from physics. A new art style or a WebGL renderer can replace them.

### UI, audio, i18n, platform

- The UI is plain DOM: accessible buttons, focus handling, ARIA labels, and keyboard control on the board.
- Audio is synthesised with Web Audio (pentatonic chimes plus a soft delay), so it needs no asset files.
- Strings live in `i18n/en.ts` and `i18n/de.ts`, and level text is localised in place. `en` is the fallback.
- Storage sits behind a `KeyValueStore` interface (localStorage today; Capacitor Preferences or cloud sync later).
- The service worker precaches the whole build. The precache list is generated at build time in `vite.config.ts`.

## Extension points

| To add… | Do this |
| --- | --- |
| a new object (e.g. wave plate, phosphor, corner reflector) | register an `EntityType` in `core/entities`, a drawer in `render/drawers.ts`, and a name in `i18n` |
| new physics | write an `Interaction` in `core/interactions.ts` |
| a new game mode or win condition | `registerGoal('name', rule)` and set `"goal": { "type": "name" }` in a level |
| a level | follow `docs/LEVEL-DESIGN.md`: drop a JSON file into its world folder, run `npm run level -- check` on it and list it in `src/levels/worlds.json`; tests check it automatically |
| a world | add a folder and an entry in `worlds.json` with its new piece, parent(s) and a `map` position near its parents (trails should not cross; a test checks that boxes don't overlap) |
| a language | add `i18n/<lang>.ts` and register it in `LANGUAGES` |
| a theme | create another `Theme` object (`render/theme.ts`) |
| a platform (app stores) | wrap `dist/` with Capacitor or Tauri and swap `platform/storage.ts` if needed |

## Roadmap ideas

- **More content:** portals/fibre optics, moving or rotating mirrors on timers, one-way glass, and fresnel losses on glass in a "realistic" world.
- **Modes:** level editor with share codes (the level JSON plus the solver to verify solvability), a time-attack "catch the moving light" mode, and a sandbox. Daily puzzles could gain lenses and colours using the same generate-and-verify approach.
- **Polish:** colour-blind patterns on coloured targets, light theme, haptics on mobile (via a platform adapter), and analytics-free play statistics.
- **Tech:** move tracing into a Web Worker if levels grow very large, and add a WebGL renderer for richer bloom on capable devices.
