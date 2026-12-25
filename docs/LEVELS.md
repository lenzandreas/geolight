# Writing levels

Levels live in one folder per world, `src/levels/<world>/<id>.json`. Their order and the world tree are defined in `src/levels/worlds.json`:

```json
{ "id": "splitter", "name": { "en": "Forks", "de": "Gabelungen" }, "object": "splitter", "parents": ["mirror"], "map": { "x": 1.1, "y": 2.5 }, "levels": ["half-and-half", "fork", "…"] }
```

Worlds belong to galaxies, defined in `src/levels/galaxies.json`, each a star map with one idea: *Beams* lasers; *Glow* diffuse light (bulbs, sunlight) and the lenses and dishes that gather it; *Echo* a mirrored border (`"edges": "mirror"`: light bounces back with half its power); *Loop* a wrapped border (`"edges": "wrap"`: light leaving one side comes back in at the same place on the opposite side, going the same way, with half its power; through a corner, through the opposite corner). *Rooms* large boards divided into rooms (`"rooms": true` in `galaxies.json`): light is planned from room to room through doors, slits, gates and fibres; every level of its worlds must be a rooms level (`isRoomsLevel` in `src/level/rooms.ts`: at least 140 cells, at least two rooms of 25+ cells), and no other level may be. See `ROOMS-GALAXY.md`. *Eclipse* a day and a night (`"dayNight": true`): lasers shine by day only, and fixed moonstones keep light for the night; every level has a moonstone. See `ECLIPSE-GALAXY.md`.

```json
{ "id": "glow", "name": { "en": "Glow", "de": "Schein" }, "tagline": { "en": "…", "de": "…" }, "signature": ["bulb", "sun"], "origin": { "x": 2.4, "y": 5.2 }, "colour": "#ffb27a" }
```

The rules, all enforced by `npm test`:

- **Galaxies.** Every world names its `galaxy`. A galaxy only groups worlds that belong together and has no say in progress: worlds open from their parents alone, and a parent may sit in any galaxy (*Gathering Light* in Glow opens from *Forks* in Beams; *Spectrometer* in Beams from *Haze* in Glow). A galaxy counts as open once one of its worlds is; until then its map names the worlds that lead into it. `worlds.json` lists every world after its parents. A world with its own piece may only open from another galaxy with a single parent (its way in).
- **The universe.** All galaxies share one map. `origin` shifts the galaxy's worlds (their `map` positions) to its place on it, in the same units. The one layout serves wide and tall screens alike. `colour` tints the galaxy's nebula, trails and world glow. A world whose parent sits in another galaxy is joined to it by an ordinary trail (a bridge), drawn faint until it is lit or one of its worlds is pointed at. `tests/skymap.test.ts` keeps galaxies apart and every trail, bridges included, clear of the worlds it passes, with small and large cards; if one fails, move the galaxy's origin or its worlds. Every galaxy also has a page in the notebook (`src/notebook/galaxyPages.ts`).
- **Bridge worlds.** A world without its own piece and with a parent in another galaxy is a bridge (e.g. *Observatory*). It doesn't have to use every parent's piece in every level. Instead every level (and its shadow level) uses a piece introduced in its own galaxy or one of the galaxy's `signature` entities (for Glow: a bulb or sunlight), and only pieces it knows (see *Which pieces a world may use*). Give it an `about` text: a design note on what holds its levels together (the game does not show it). Split its path by theme.
- **Board rules.** A galaxy can change a rule of the board itself instead of bringing a piece or a light: Echo has `"edges": "mirror"`, Loop has `"edges": "wrap"`, Eclipse has `"dayNight": true`. Every level of its worlds (shadow levels too) must state the galaxy's `edges` itself, and no other level may. Its worlds mostly bring no piece of their own and build on earlier ones; one may bring a piece in again as its theme (*Orbit*: black holes, *Colour Box*: dichroic mirrors). On a mirror board a single ring soaks up nearly all the light, so share it out among several strict rings and count bounces (each halves the light).
- **Where diffuse light goes.** Regular levels with a `bulb` or `sun` belong in Glow. Shadow levels anywhere may use sunlight as a floodlight for their screens.
- **Which pieces a world may use.** A world opens when each of its `parents` has 4 solved levels. Its levels may use the union of the pieces its parents may use, plus at most one piece more, which its parents don't know:
  - `object`: the piece the world is about (a `PieceKind` in `src/level/worlds.ts`). Every level uses it.
  - or `extra`: a piece the levels may use without it being the theme (not every level has to). Bridge and board-rule worlds use this to take a piece from another branch instead of adding a parent for it (*Wraparound* takes glass this way instead of having *Through the Glass* as a second parent).

  The piece may already have been introduced on another branch of the tree: a world may bring it in again for players who come its way, so its levels must then explain it as if it were new. Only the parents count, not the rest of the tree. Prefer that to a second parent when the parent would bring only that one piece. Sources, targets, sensors, walls, slits, photocells and gates are level features and can be used anywhere.
- **Map position.** `map` places the world within its galaxy, in units of about one world box (x to the right, y down). Put it near its parents so the trails stay short and don't cross. Trails bend around other worlds by themselves, and `tests/skymap.test.ts` fails if a trail still passes over or too close to a world: then move the world.
- **Worlds that deepen one parent.** A world with a single parent and no `object` brings nothing new but holds its levels together by another common aspect, which its `about` text names (*Shares*: splitting light into exact amounts, after *Forks*). Its levels use the parent's piece, if the parent has one. Use this to turn a long split path into a world of its own.
- **Combining worlds.** A world with two or more `parents` may leave out `object`. It introduces nothing and combines its parents' pieces instead: every level uses each parent's piece (in the tray or pre-placed), and may use anything from the ancestors (e.g. *Kaleidoscope*: polarizer + grating). A combining world that reaches into another galaxy follows the bridge rule above instead. Keep these worlds hard; they are for players who know both pieces well. A combination must be new: two parents where one is an ancestor of the other add no pieces, so make a split path in the world instead (below).
- **Paths that split.** A world's `levels` is a path, and its last entry may be a split instead of a level id: a list of two or more equal paths that all continue from the level before it, and may split again. There is no main path: every level counts towards opening child worlds. Its constellation draws each path as its own branch from the level before the split (two arms, two towers…), so the paths open side by side. Use a split for levels with the world's pieces but another focus (Observatory: gathering light vs. bending it). Once a path is long enough for a world of its own (6 levels), it may become one that deepens the parent instead (*Shares* came out of *Forks*).

  ```json
  "levels": ["summer-road", [["observatory", "…"], ["einstein-ring", "…"]]]
  ```
- **A constellation per world.** `src/levels/skies.json` holds each world's picture in stars, keyed by world id: something that fits the world (a fork for *Forks*, a key for *Locked Doors*). The same picture is the small one on the world's card and the large one on its screen. `stars` has one `[x, y]` per level in play order (any units, y downwards), `extra` holds stars that only finish the picture, and `lines` lists chains of stars: level numbers from 1, extra stars by letter (`"1-2-3-a-4"`). The lines are also the world's map: the first star is the start and open from the beginning, and any other level opens once a level joined to it by a line is solved (a line through extra stars joins its ends). Levels are listed easy to hard, so their stars fill the picture outwards: along a path, no level may sit nearer the start than one before it (a test checks the distance in lines). Choose the start, and the lines, so that the player soon has two or three levels to choose from; a picture that is a single line gives no choice, which suits only a world whose order matters. Number the stars by their distance from the start. Keep the picture roughly as wide as tall or wider, and no two stars closer than about a seventh of its longer side, so the names fit on a phone (the world screen never stretches the picture; where names still find no room it spreads the stars a little and shows it all smaller). Adding or removing a level means redrawing its world's picture; a test checks the star count. The world screen puts each name on the side of its star where it is clear; where that looks wrong, `names` sets the side by level number (`"names": { "7": "above" }`; `below`, `above`, `left`, `right` or a corner such as `below-right`), for every screen size and language. Check a phone width (360 px) in both languages: a long German compound that finds no room gets a soft hyphen (`"Zusammen\u00adgelegt"`) rather than a side.
- **Bonus levels.** A world may list `"bonus": [...]` after its `levels`: extra-hard levels that hang off its constellation as stars near the start and lead nowhere (the feet of *Shares*' balance, the horizon under *Mirage*'s palm). They open like any other level, count for the world, and are exempt from the rule that harder levels lie further out. Their stars come last in `skies.json`, in the same order.
- **At least 6 levels per world**, ordered from easy to hard.
- **One shadow level per world**, named in the world's `"shadow"` field and stored in the world's folder. It is judged by `screen` entities and has no rings. It may use the pieces the world knows plus the shade (`blocker`), and has to use the world's own piece. It opens after 4 regular levels, gives a moon instead of stars and counts for nothing else.
- Every level file is listed by exactly one world.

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
| `bulb` | `color`, `power` (1), `rays` (90) |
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
| `polarizer` | none: a disc whose axis is its `angle` (mod 180°). Unpolarized light loses half its power, polarized light keeps cos²(angle difference) (Malus's law); either way it leaves polarized along the axis. A reflection turns an axis α into −α (0° and 90° stay) |
| `polCube` | none: a polarizing cube. Its coating faces `angle` like a mirror. Light polarized at 0° passes straight through, light polarized at 90° is mirrored, other polarized light divides (cos² through, sin² mirrored), unpolarized light half and half. Both beams leave polarized and nothing is lost. Turning the cube only turns the mirrored beam; which light passes stays the same. On boards with a cube, polarized beams carry small marks along their swing |
| `blackHole` | `rs` (0.2): Schwarzschild radius in cells; light passing at distance b turns by 2·rs/b towards it (more on close passes), and light coming within 2.6·rs (its shadow) is swallowed. `reach` (2): its pull is ignored further away. It can't be rotated |
| `photocell` | `required` (0.1): powered once it receives this much light |
| `gate` | `w`, `h` like a wall, `by`: a photocell id (or a list of ids). It opens while all of them are powered; a gate can't hold itself open with light that only gets through once it is open |
| `grating` | `spacing` (1000): line spacing in nanometres. A third of the light goes straight on (all colours), a third to each side, where each colour turns by the grating equation sin θ = sin θᵢ ± λ/spacing (red 650 nm, green 530 nm, blue 450 nm). A side beam that can't exist gives its share to the straight beam. So a white laser gives side beams of 1/9 per colour |
| `heater` | none: a hot plate facing `angle`. Light passing through the cell in front of it curves away from the plate, by 15° for a full pass along the plate, whatever direction it came from. Two plates in a row give about 30°; a plate on the other side undoes the turn and leaves the beam shifted (one row after about four cells). The plate itself absorbs. It turns only in quarter turns |
| `phosphor` | `color` (`green`), `eff` (1), `rays` (90): a glow stone. It catches light like a ring (and shades what is behind it), then shines all round like a bulb in its own colour, with the light it caught that is bluer than that colour (blue for a green stone, blue and green for a red one); light of its own colour or redder is lost. It can't be turned. The tracer traces again with the stones lit until their glow settles, so stones can feed each other |
| `moonstone` | none; only on boards with a day and a night. By day it catches all light that falls on it, from any side; by night it sends it out as one beam along its `angle`, with the same colours and power, unpolarized |
| `fibre` | `to`: the id of the other end. One end of a glass fibre; both ends need an `id` and name each other. Light that comes into an end's mouth (from the side its `angle` faces) leaves the other end, all of it, along the way that end faces; light from behind is lost. Several beams going into one mouth come out as one beam (their sum). The polarisation is mixed and diffuse light comes out as a beam. Ends are level features (not in the tray); give an end `"lock": "rotate"` to let the player aim it. The room tool (`npm run level -- rooms`) treats a fibre as a doorway between the rooms of its ends |
| `blocker` | `size` (0.56) |
| `screen` | `pattern` (`w`): one letter per pixel, one pixel per cell from the anchor cell rightwards or downwards. `.` must stay dark, `w` wants white light, `r`/`g`/`b`/`y`/`c`/`m` want exactly those colours. `angle` (0, 90, 180 or 270) is the side it faces; the back and the frame between pixels absorb. `need` (0.3): light a white pixel needs, where each wanted colour has to bring a third of it. `limit` (0.02): the most light an unwanted colour may bring |
| `wall` | `w`, `h` in cells (anchored at the top-left cell) |
| `slit` | `gap` (0.2), `offset` (0): a one-cell barrier facing `angle` with an opening of `gap` cells, shifted sideways by `offset` |

Colours can be names (`white`, `red`, `green`, `blue`, `yellow`, `cyan`, `magenta`) or `[r, g, b]` masks. Power is split across channels, so a white laser of power 1 carries 1/3 in each of red, green and blue.

## Day and night

`"dayNight": true` gives the board a day and a night (the rule of the Eclipse galaxy, [ECLIPSE-GALAXY.md](ECLIPSE-GALAXY.md)). In the format:

- A ring, sensor or screen with `"phase": "day"` or `"phase": "night"` is there in that half only. Without a phase it must be right in both; light does not add up across them.
- Only targets may have a phase. Targets of different halves may share a cell. No piece can go on a cell taken in either half.
- Moonstones are always `fixed` and never in the tray.
- Eclipse levels use `"rotationStep": 45`.
- `show` prints both halves, one after the other.

## Lock modes

- `fixed` (default): cannot be touched.
- `rotate`: stays put but can be turned.
- `free`: can be moved and turned, but is not returned to the tray.

## Solutions, hints and checks

- `solution`: steps with `type` place tray pieces, steps with `id` turn or move pre-placed ones. `par` defaults to the number of tray steps.
- `intro` is the first hint (free); later hints reveal the solution one step at a time. `"introOnStart": true` only for tutorial levels that explain the controls.
- Rings that need different amounts are drawn with bands as thick as their `required`, relative to the largest. With bulbs, choose `required` by experiment.
- `npm test` checks that every level is unsolved at the start, wins with 3 stars from its solution, and (with several pieces) can't be won with one. `npm run level -- show|check` and the procedure in [LEVEL-DESIGN.md](LEVEL-DESIGN.md) do the rest; `npm run dev` with `#/level/<id>?solve` shows it in the game.

## The solver, the hunt and the level report

The solver (`src/level/solver.ts`, how it prunes is in its header) is exhaustive. Its cost grows about 300-fold per tray piece, so it proves things for up to about 3 tray pieces within a minute; pieces that can only be turned are cheap. For bigger trays the **hunt** (`solve(level, { hunt: true })`) follows only one of the placements of a piece that leave the same light and tries the most promising first: every solution it reports is real, but "none found" is evidence, not proof.

`npm run report` runs both on every laser level (or the ones in `REPORT_LEVELS=a,b`; `REPORT_DIFFUSE=1` adds bulbs and sunlight) and prints how many par solutions each has, how many different layouts they are, the fewest pieces any solution needs, and how many boards a progress-chasing search tries before it finds a solution. Two solutions are the same layout when the light travels along the same lines. It flags:

- **BEATS-PAR**: a solution needs fewer pieces than par, so the level is easier than intended (and some tray piece is never needed).
- **LOOSE**: 10 or more layouts, so almost any reasonable try works.
- **HUNT**: the exact search ran out of budget and the hunt was used.
- **PARTIAL / UNSOLVED**: the search budget ran out (raise it with `REPORT_NODES`), so the counts are lower bounds.

Early levels in a world can be loose. For the later ones, aim for one to three layouts.

## Shadow levels

A pixel is 0.4 cells wide, centred in its cell, so a shade (0.56) or a mirror at 45° (0.64) shadows exactly one pixel and leaves its neighbours alone.

- **Flood light.** Give a `sun` as much `power` as its `width` (and about 15 `rays` per cell: each ray stands for a strip of the band, so the number only sets how the work is split, not what the screen gets). A fully lit pixel then receives 0.4 (0.133 per colour), which the default `need` of 0.3 accepts and half-covered pixels fail. For an even `width`, put the sun on a half row (`"y": 2.5`) so that the band covers whole rows.
- **Thresholds are the puzzle.** Lower `need` and dimmed light still counts (0.15 accepts half the light after a beam splitter or one polarizer, 0.045 an eighth). Raise it above 0.4 and the light has to be gathered by a lens or a concave mirror first.
- **Ribbons.** A sun of `width` 0.4 is a ribbon as wide as a pixel. Shift it off its row (`"y": 1.22`) for levels about small sideways moves.
- **Lines.** Lasers through a prism or a grating land on a screen as coloured dots. Only some distances and angles put every colour on a pixel centre, so find those by trying each cell and angle and write the pattern from what the screen shows. Lines that hit the frame between two pixels are simply absorbed.
- Shadow levels are checked like any other: unsolved at the start, solved by the reference solution, not solvable with one piece if the solution has several.
