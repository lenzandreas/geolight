# Level and world files

Levels are `src/levels/<world>/<id>.json`; the order and the world tree are in `worlds.json`, galaxies in `galaxies.json`, constellations in `skies.json` (all in `src/levels/`). `npm test` enforces the rules below. How to design a level: [LEVEL-DESIGN.md](LEVEL-DESIGN.md).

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

- **Coordinates:** cells, `x` to the right, `y` **down**; a piece sits at the centre of its cell.
- **`angle`:** degrees, 0 = right, 90 = down. Beam direction for sources; for thin optics the way the surface **faces** (a mirror at 135° turns a rightward beam down). Players turn pieces by `rotationStep` (15°).
- **`lock`** of a pre-placed piece: `fixed` (default), `rotate` (turn only), `free` (move and turn, but not back to the tray).
- **`solution`:** steps with `type` place tray pieces, steps with `id` turn or move pre-placed ones. `par` defaults to the number of tray steps.
- **`intro`** is the first, free hint. `"introOnStart": true` only for tutorials that explain the controls.
- **Every level** is unsolved at the start, wins with 3 stars from its solution and, with several pieces, can't be won with one.

## Entity types and parameters

| type | params (defaults) and behaviour |
| --- | --- |
| `laser` | `color` (`white`), `power` (1), `pol` (null = unpolarized, or an axis in degrees) |
| `bulb` | `color`, `power` (1), `rays` (90) |
| `sun` | `color`, `power` (1), `width` (3 cells), `rays` (90) |
| `sink` | A ring. `required` (0.9), `color` (`white` = any), `strict` (false; true: off-colour light above 0.02 spoils it), `each` (false; true: every colour of `color` must bring an equal share), `pol` (null, or the axis that counts; with `strict` other light spoils it), `radius` (0.32). Bands are drawn as thick as `required`, relative to the largest |
| `sensor` | `limit` (0.02): more light blocks the win |
| `mirror` | `reflectance` (1) |
| `splitter` | `ratio` (0.5) |
| `filter` | `color` (`red`) |
| `dichroic` | Colour mirror. `color` (`red`): reflects these channels, passes the others, absorbs nothing. Turned round it merges two beams |
| `lens` | `f` (2 cells; negative = diverging) |
| `curvedMirror` | `f` (1.5); its back absorbs |
| `prism` | `n` per channel ([1.38, 1.5, 1.64]), `radius` (0.46) |
| `block` | Glass. `n` (1.5), `size` (0.8) |
| `diffuser` | Frosted glass. `rays` (24), `spread` (40): light leaves the far side as an unpolarized fan of ±`spread` degrees round the way the pane faces, whatever its angle on the way in |
| `polarizer` | Its axis is `angle` (mod 180°). Unpolarized light loses half, polarized light keeps cos² of the difference; it leaves polarized along the axis. A reflection turns an axis α into −α |
| `polCube` | Polarizing cube, faces `angle` like a mirror: 0° light passes, 90° light is mirrored, other polarized light divides (cos² through, sin² mirrored), unpolarized light half and half; nothing is lost. Boards with one, and day/night boards with a polarizer, show marks along polarized beams |
| `blackHole` | `rs` (0.2), `reach` (2): light passing at distance b turns by 2·rs/b (more up close); within 2.6·rs it is swallowed. Can't be turned |
| `grating` | `spacing` (1000 nm): a third straight on, a third to each side at sin θ = sin θᵢ ± λ/spacing (red 650, green 530, blue 450 nm). A side beam that can't exist gives its share to the straight one |
| `heater` | Hot plate facing `angle`: a full pass through the cell in front of it turns light 15° away from the plate. A plate on the other side undoes the turn. The plate absorbs. Turns by 90° only |
| `phosphor` | Glow stone. `color` (`green`), `eff` (1), `rays` (90): catches light like a ring and shines all round in its colour with the caught light bluer than that; the rest is lost. Can't be turned |
| `moonstone` | Day/night boards only: catches all light by day and sends it out by night as one unpolarized beam along `angle`. Always `fixed` |
| `sunstone` | Day/night boards only: the other way round. Catches light by night and sends half of it out by day; dark on the first morning. Always `fixed` |
| `fibre` | One end of a glass fibre. `to`: the other end's `id` (each names the other). Light into its mouth (the side `angle` faces) leaves the other end, all of it, as one unpolarized beam; light from behind is lost. Works both ways. A level feature, not for the tray; `"lock": "rotate"` lets the player aim an end |
| `blocker` | Shade. `size` (0.56) |
| `photocell` | `required` (0.1): powered once it gets this much light |
| `gate` | `w`, `h`, `by`: a photocell id or a list. Open while all are powered; can't hold itself open |
| `wall` | `w`, `h` in cells, anchored at the top-left cell |
| `slit` | `gap` (0.2), `offset` (0): a one-cell barrier facing `angle`, with an opening |
| `screen` | `pattern` (`w`): one letter per pixel, one pixel per cell rightwards or downwards: `.` dark, `w` white, `r g b y c m` exactly that colour. `angle` (0/90/180/270): the side it faces. `need` (0.3): light a white pixel needs, a third of it per colour. `limit` (0.02): most light of an unwanted colour |

Colours are names (`white red green blue yellow cyan magenta`) or `[r, g, b]` masks. A white laser of power 1 carries 1/3 per channel.

**Day and night** (`"dayNight": true`, Eclipse only): a target with `"phase": "day"` or `"night"` is there in that half only, without one it must be right in both. Targets of different halves may share a cell; no piece can go on a cell taken in either half.

## Worlds

```json
{ "id": "splitter", "name": { "en": "Forks", "de": "Gabelungen" }, "galaxy": "beam", "object": "splitter", "parents": ["mirror"], "map": { "x": 1.1, "y": 2.5 }, "levels": ["half-and-half", "fork", "…"] }
```

- **Opening:** a world opens when each of its `parents` has 4 solved levels; galaxies have no say. `worlds.json` lists every world after its parents.
- **Pieces a world may use:** all its parents may use, plus at most one that they don't know: `object` (what the world is about; every level uses it and explains it) or `extra` (optional in its levels). Another branch may have introduced it already. Prefer that to a second parent that would bring only this piece. Sources, targets, sensors, walls, slits, photocells and gates can be used anywhere.
- **Worlds without an `object`** need an `about` text that names their common aspect, or several parents. With one parent they deepen its theme. With several they combine them: every level uses each parent's piece, and no parent may be an ancestor of another.
- **Bridge worlds** (no `object`, a parent in another galaxy): instead every level uses a piece introduced in the world's own galaxy or one of the galaxy's `signature` entities. In galaxies with a board rule, the rule is enough. A world with an `object` may only open from another galaxy with a single parent.
- **`levels`:** at least 6, easy to hard. The last entry may be a split: a list of equal paths that all continue from the level before it (`["a", [["b"], ["c"]]]`).
- **`bonus`:** extra-hard levels that hang off the constellation near its start and lead nowhere; they count for the world.
- **`shadow`:** exactly one per world, judged by screens, no rings. It has to use the world's own piece and may use shades. It opens after 4 levels and gives a moon that counts for nothing else.
- **`map`:** place within the galaxy in units of about one world box, near the parents and where its trails cross few others. If `tests/skymap.test.ts` finds a trail too close to a world, move the world.

## Galaxies

Rules of their boards, and why: [GALAXIES.md](GALAXIES.md). `origin` places the galaxy on the one map (all galaxies, same units), `colour` tints it, `edges` / `rooms` / `dayNight` is its board rule. Every level of the galaxy, shadow levels too, states `edges` or `dayNight` itself, and no other level may have it. Regular levels with a `bulb` or `sun` belong in Glow. Every galaxy has a notebook page (`src/notebook/galaxyPages.ts`).

## Constellations (`skies.json`)

Each world has a picture in stars that fits it: `stars` has one `[x, y]` per level in play order (bonus levels last; any units, y down), `extra` holds stars that only finish the picture, `lines` are chains such as `"1-2-3-a-4"`.

- The lines are the world's map: star 1 is open, any other level opens once a level joined to it (also through extra stars) is solved. No level may be fewer lines from the start than one before it on its path. Let the player soon choose between two or three levels.
- Make it at least as wide as tall, with no two stars closer than a seventh of its longer side.
- Adding or removing a level means redrawing the picture.
- Names place themselves; `"names": { "7": "above" }` overrides a side for all screens. Check at 360 px width in both languages; give long German compounds a soft hyphen (`\u00ad`).

## Shadow levels

- A pixel is 0.4 cells wide, so a shade or a mirror at 45° shadows exactly one.
- **Flood light:** a `sun` with `power` = `width` and about 15 `rays` per cell gives a fully lit pixel 0.4. For an even `width` put it on a half row (`"y": 2.5`).
- **`need`** sets the puzzle: 0.15 accepts half the light, 0.045 an eighth; above 0.4 the light has to be gathered first.
- A sun of `width` 0.4 is a ribbon as wide as a pixel, for small sideways moves.
- Coloured lines from prisms and gratings hit pixel centres only from some cells and angles: try them and write the pattern from what the screen shows.
