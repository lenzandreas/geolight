# Writing levels

Levels live in one folder per world, `src/levels/<world>/<id>.json`. Their order and the world tree are defined in `src/levels/worlds.json`:

```json
{ "id": "splitter", "name": { "en": "Forks", "de": "Gabelungen" }, "object": "splitter", "parents": ["mirror"], "map": { "x": 1.1, "y": 2.5 }, "levels": ["half-and-half", "fork", "…"] }
```

Worlds belong to galaxies, defined in `src/levels/galaxies.json`. A galaxy is a star map of its own with one idea that sets it apart: *Beams* holds laser levels, *Glow* the levels with diffuse light (bulbs and sunlight) and the lenses and dishes that gather and spread it, and *Echo* the levels whose border is a mirror (`"edges": "mirror"`): light that reaches the edge bounces back with half its power.

```json
{ "id": "glow", "name": { "en": "Glow", "de": "Schein" }, "tagline": { "en": "…", "de": "…" }, "opens": { "after": "beam", "worlds": 6 }, "signature": ["bulb", "sun"], "sky": { "x": 0.78, "y": 0.42 }, "colour": "#ffb27a" }
```

The rules, all enforced by `npm test`:

- **Galaxies.** Every world names its `galaxy`. The first galaxy is open from the start; every later one has `opens`: it opens once that many worlds of the `after` galaxy are lit (opened and 4 levels solved). Its worlds still open from their parents as always, and a parent may sit in an earlier galaxy (never a later one): *Gathering Light* in Glow opens from *Forks* in Beams, so the mirror and splitter come first. A world with its own piece may only do that with a single parent (its galaxy's way in).
- **Overview and links.** `sky` places the galaxy on the galaxy overview (fractions of its width and height; tall screens read it sideways) and `colour` tints its haze; the test keeps galaxies apart and inside the overview. A link to a world in another galaxy shows on the star map as a short trail out of the world with a label, placed automatically in free sky; if the test can't find room for one, move the world or its neighbours.
- **Bridge worlds.** A combining world with a parent in another galaxy is a bridge (*Observatory*: Dishes and Spreading Out from Glow, Stained Glass, Curved Space and Kaleidoscope from Beams). It doesn't have to use every parent's piece in every level. Instead every level (and its shadow level) uses a piece introduced in its own galaxy or one of the galaxy's `signature` entities (for Glow: a bulb or sunlight), and only pieces its ancestors know. Give it an `about` text, which its world screen shows instead of the list of combined pieces. Split its path by theme.
- **Board rules.** A galaxy can change a rule of the board itself instead of bringing a piece or a light: Echo has `"edges": "mirror"`. Every level of its worlds (shadow levels too) must say `"edges": "mirror"` itself, and no other level may; the test and `check` keep the two in step. Its worlds introduce no piece: *Mirror Box* (from Stained Glass and Polarity) uses mirrors, splitters, glass, filters and polarizers, *Hall of Mirrors* (from Mirror Box, Kaleidoscope and Curved Space) adds prisms, gratings and black holes, with glass and polarized light among them. *Infinity Room* (from Hall of Mirrors, Dishes and Spreading Out) puts lenses and curved mirrors behind them: a lens in a laser beam bends only light that misses its middle, so on these boards nobody can picture where it goes. On a mirror board a single ring soaks up nearly all the light, so these levels share it out among several strict rings and count bounces (each one halves the light).
- **Where diffuse light goes.** Regular levels with a `bulb` or `sun` belong in Glow. Beams shadow levels keep using sunlight as a floodlight for their screens; that is part of the shadow mechanic, not diffuse-light optics.

- **One new piece per world.** `object` is the piece the world introduces (`mirror`, `splitter`, `lens`, `divergingLens`, `curvedMirror`, `block`, `filter`, `prism`, `polarizer`, `blackHole`, `grating`, `heater`, `dichroic`). A world may have several `parents`; it opens when each of them has 4 solved levels and can use all of their pieces. Every level in the world uses it, and may otherwise only use pieces introduced by the world's ancestors. Sources, targets, sensors, walls, slits, photocells and gates are level features and can be used anywhere.
- **Map position.** `map` places the world on its galaxy's star map, in units of about one world box (x to the right, y down). Put it near its parents so the trails stay short and don't cross. Trails bend around other worlds by themselves, and `tests/skymap.test.ts` fails if a trail still passes over or too close to a world: then move the world.
- **Combining worlds.** A world with two or more `parents` may leave out `object`. It introduces nothing and combines its parents' pieces instead: every level uses each parent's piece (in the tray or pre-placed), and may use anything from the ancestors. *Kaleidoscope* (polarizer + grating), *Stained Glass* (glass block + filter), *Curved Space* (hot plate + black hole) and *Shimmer* (hot plate + polarizer) are four. A combining world that reaches into another galaxy follows the bridge rule above instead. Keep these worlds hard; they are for players who know both pieces well. A combination must be new: two parents where one is an ancestor of the other add no pieces, so make a split path in the world instead (below).
- **Paths that split.** A world's `levels` is a path, and its last entry may be a split instead of a level id: a list of two or more equal paths that all continue from the level before it, and may split again. There is no main path: each level opens when at most one level on its own way from the world's start is unsolved, so the paths open side by side, and every level counts towards opening child worlds. The world screen draws the paths side by side under the split. Use a split for levels with the world's pieces but another focus. Forks splits after *Both Halves*: one path keeps splitting beams, the other is about sharing light out. Its levels turn pieces in 45° steps (`rotationStep`), so the light runs along rows and columns and the puzzle is the amounts: solar cells that hold gates open, rings that need more than half, beams merged in one splitter, and loops that feed a splitter's lost half back into it.

  ```json
  "levels": ["half-and-half", "fork", "merge", "both-halves", [["twin-forks", "…"], ["pay-the-toll", "…"]]]
  ```
- **At least 6 levels per world**, ordered from easy to hard.
- **One shadow level per world**, named in the world's `"shadow"` field and stored in the world's folder. It is judged by `screen` entities and has no rings. It may use the pieces the world knows plus the shade (`blocker`), and has to use the world's own piece. It opens after 4 regular levels, gives a moon instead of stars and counts for nothing else.
- Every level file is listed by exactly one world.

The test suite checks every level automatically.

```json
{
  "schema": 1,
  "id": "fork",
  "name": { "en": "A Fork in the Beam", "de": "Gabelung" },
  "intro": { "en": "…", "de": "…" },
  "grid": { "w": 10, "h": 7 },
  "par": 3,
  "entities": [
    { "type": "laser", "x": 0, "y": 3, "angle": 0 },
    { "type": "sink", "x": 8, "y": 0, "params": { "required": 0.45 } },
    { "id": "m1", "type": "mirror", "x": 3, "y": 3, "angle": 90, "lock": "rotate" },
    { "type": "wall", "x": 6, "y": 1, "params": { "w": 1, "h": 1 } }
  ],
  "inventory": [{ "type": "splitter", "count": 1 }, { "type": "mirror", "count": 2 }],
  "solution": [
    { "type": "splitter", "x": 2, "y": 3, "angle": 45 },
    { "id": "m1", "x": 3, "y": 3, "angle": 45 }
  ]
}
```

## Coordinates and angles

- `x`, `y` are grid cells: `x` to the right, `y` **down**. A piece sits at the centre of its cell.
- `angle` is in degrees, with 0° = right and 90° = down. For sources it is the beam direction. For thin optics it is the direction the surface **faces** (its normal). For example, a mirror at 135° turns a rightward beam downward.
- Players rotate in `rotationStep` increments (default 15°).

## Entity types and parameters

| type | params (defaults) |
| --- | --- |
| `laser` | `color` (`white`), `power` (1), `pol` (null = unpolarized, or an axis in degrees) |
| `bulb` | `color`, `power` (1), `rays` (720) |
| `sun` | `color`, `power` (1), `width` (3 cells), `rays` (90) |
| `sink` | `required` (0.9), `color` (`white`, i.e. accepts all), `strict` (false: off-colour light spoils it), `each` (false: every colour of `color` must bring an equal share, for mixing), `pol` (null, or an axis in degrees: only light polarized along it counts; with `strict` other light spoils it), `radius` (0.32) |
| `sensor` | `limit` (0.02): more light than this blocks the win |
| `mirror` | `reflectance` (1) |
| `splitter` | `ratio` (0.5) |
| `filter` | `color` (`red`) |
| `dichroic` | `color` (`red`): a colour mirror. It reflects the channels of `color` like a mirror and lets the others pass straight through, absorbing nothing. Turned the other way round it merges two beams onto one line |
| `lens` | `f` (2 cells; negative = diverging) |
| `curvedMirror` | `f` (1.5); its back absorbs |
| `prism` | `n` per channel ([1.38, 1.5, 1.64]), `radius` (0.46) |
| `block` | `n` (1.5), `size` (0.8) |
| `polarizer` | none: a disc whose axis is its `angle` (mod 180°). Unpolarized light loses half its power, polarized light keeps cos²(angle difference) (Malus's law); either way it leaves polarized along the axis |
| `blackHole` | `rs` (0.2): Schwarzschild radius in cells; light passing at distance b turns by 2·rs/b towards it (more on close passes), and light coming within 2.6·rs (its shadow) is swallowed. `reach` (2): its pull is ignored further away. It can't be rotated |
| `photocell` | `required` (0.1): powered once it receives this much light |
| `gate` | `w`, `h` like a wall, `by`: a photocell id (or a list of ids). It opens while all of them are powered; a gate can't hold itself open with light that only gets through once it is open |
| `grating` | `spacing` (1000): line spacing in nanometres. A third of the light goes straight on (all colours), a third to each side, where each colour turns by the grating equation sin θ = sin θᵢ ± λ/spacing (red 650 nm, green 530 nm, blue 450 nm). A side beam that can't exist gives its share to the straight beam. So a white laser gives side beams of 1/9 per colour |
| `heater` | none: a hot plate facing `angle`. Light passing through the cell in front of it curves away from the plate, by 15° for a full pass along the plate, whatever direction it came from. Two plates in a row give about 30°; a plate on the other side undoes the turn and leaves the beam shifted (one row after about four cells). The plate itself absorbs. It turns only in quarter turns |
| `blocker` | `size` (0.56) |
| `screen` | `pattern` (`w`): one letter per pixel, one pixel per cell from the anchor cell rightwards or downwards. `.` must stay dark, `w` wants white light, `r`/`g`/`b`/`y`/`c`/`m` want exactly those colours. `angle` (0, 90, 180 or 270) is the side it faces; the back and the frame between pixels absorb. `need` (0.3): light a white pixel needs, where each wanted colour has to bring a third of it. `limit` (0.02): the most light an unwanted colour may bring |
| `wall` | `w`, `h` in cells (anchored at the top-left cell) |
| `slit` | `gap` (0.2), `offset` (0): a one-cell barrier facing `angle` with an opening of `gap` cells, shifted sideways by `offset` |

Colours can be names (`white`, `red`, `green`, `blue`, `yellow`, `cyan`, `magenta`) or `[r, g, b]` masks. Power is split across channels, so a white laser of power 1 carries 1/3 in each of red, green and blue.

## Lock modes

- `fixed` (default): cannot be touched.
- `rotate`: stays put but can be turned.
- `free`: can be moved and turned, but is not returned to the tray.

## Checklist

1. Give the level a reference `solution`. Steps with `type` place tray pieces; steps with `id` turn pre-placed ones. The `intro` text is the first hint (free, it doesn't cost a star); after it, hints reveal the solution one step at a time. Set `"introOnStart": true` only for tutorial levels whose text explains the controls.
2. Run `npm test`. It checks that the level is unsolved at the start, that the solution wins with 3 stars, and that multi-piece levels can't be solved with a single piece.
3. Use `npm run level -- show <id> --solve` for a text picture of the board with its light, or `npm run dev` and open `#/level/<id>` (add `?solve` to see the solution) to check that it looks right.
4. Black holes and hot plates act at a distance, so the solver also tries them next to lit cells. Levels with sunlight or bulbs plus black holes trace slowly; keep their trays small.
5. If sinks need different amounts, players see it: each ring's band is drawn as thick as its `required`, relative to the largest one on the board.
6. For diffuse sources (bulbs), choose `required` values from experiment. The solver API (`src/level/solver.ts`) helps there: rings show progress relative to `required`.
7. Run `npm run level -- check <id or file>` to see whether the level has a shortcut, how many solutions it has and how hard it is. [LEVEL-DESIGN.md](LEVEL-DESIGN.md) is a step-by-step procedure built on these commands.

## The solver, the hunt and the level report

The solver (`src/level/solver.ts`) is exhaustive: it tries tray pieces wherever the light goes, turns `rotate` pieces once light reaches them and moves `free` pieces. It visits each set of placements once and drops placements the light doesn't touch. For the last piece it also skips cells that cannot win: a piece only changes light that crosses its cell, so it is not tried where too little light enters to fill the rings, or where the light that trips a sensor or spoils a ring never passed. The cost still grows about 300-fold per tray piece, so it proves things for up to about 3 tray pieces within a minute. Pieces that can only be turned are cheap.

For bigger trays there is the **hunt** (`solve(level, { hunt: true })`). Of the placements of one piece that leave the same light on the board (a filter at another angle, a polarizer one cell further along its beam) it follows only the first, and it tries the placements that fill the rings most first. Every solution it reports is real. It can miss a solution in which such a piece has to stand in one particular cell because another beam crosses the alternatives, so "none found" is strong evidence and not proof.

`npm run report` runs both on every laser level (or the ones in `REPORT_LEVELS=a,b`; `REPORT_DIFFUSE=1` adds bulbs and sunlight) and prints how many par solutions each has, how many different layouts they are, the fewest pieces any solution needs, and how many boards a progress-chasing search tries before it finds a solution. Two solutions are the same layout when the light travels along the same lines. It flags:

- **BEATS-PAR**: a solution needs fewer pieces than par, so the level is easier than intended (and some tray piece is never needed).
- **LOOSE**: 10 or more layouts, so almost any reasonable try works.
- **HUNT**: the exact search ran out of budget and the hunt was used.
- **PARTIAL / UNSOLVED**: the search budget ran out (raise it with `REPORT_NODES`), so the counts are lower bounds.

Early levels in a world can be loose. For the later ones, aim for one to three layouts.

## Shadow levels

A pixel is 0.4 cells wide, centred in its cell, so a shade (0.56) or a mirror at 45° (0.64) shadows exactly one pixel and leaves its neighbours alone.

- **Flood light.** Give a `sun` as much `power` as its `width` and 30 `rays` per cell. A fully lit pixel then receives 0.4 (0.133 per colour), which the default `need` of 0.3 accepts and half-covered pixels fail. For an even `width`, put the sun on a half row (`"y": 2.5`) so that the band covers whole rows.
- **Thresholds are the puzzle.** Lower `need` and dimmed light still counts (0.15 accepts half the light after a beam splitter or one polarizer, 0.045 an eighth). Raise it above 0.4 and the light has to be gathered by a lens or a concave mirror first.
- **Ribbons.** A sun of `width` 0.4 is a ribbon as wide as a pixel. Shift it off its row (`"y": 1.22`) for levels about small sideways moves.
- **Lines.** Lasers through a prism or a grating land on a screen as coloured dots. Only some distances and angles put every colour on a pixel centre, so find those by trying each cell and angle and write the pattern from what the screen shows. Lines that hit the frame between two pixels are simply absorbed.
- Shadow levels are checked like any other: unsolved at the start, solved by the reference solution, not solvable with one piece if the solution has several.

## Making levels challenging

A level gets harder when the first idea a player has almost works, not when the board gets bigger. [LEVEL-DESIGN.md](LEVEL-DESIGN.md) has the full list of what makes a level hard and a procedure for building one. Levels to look at for examples: `colour-keys` and `purple-rain` (decoys and a tight par; the win card tells players that fewer pieces are enough), `white-stays-white` (a grating turned steeply loses one rainbow into the straight beam) and `purple-rain` again (light going back through a prism a second time).
