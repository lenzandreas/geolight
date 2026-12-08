# Loop: a galaxy with wrapped edges

Proposal and build. The galaxy and its first three worlds, *Wraparound*, *Orbit* and *Lattice*, are playable; the worlds after them are ideas.

## The idea

The board has no end. Light that leaves one side comes back in at the same place on the opposite side, still going the same way, with half its power. Light that leaves through a corner comes back through the opposite corner. The board is a torus (`"edges": "wrap"`).

Echo changed the border into a mirror; Loop turns it into a door. Both are board rules, so Loop introduces no piece of its own: its worlds combine pieces the player already knows and the rule changes what those pieces can do.

### Why it is fun

- **An "aha" in every level.** The first time a ring behind a wall is lit by shooting away from it is a real surprise, and it stays a good trick: the short way is never the only way.
- **The beam keeps its direction.** Unlike a mirror edge, a wrapped beam does not come back towards you. A slanted beam crosses the board again and again on parallel lines, and a prism's fan comes back in as a second fan, offset and in a new place. It looks lovely and it is hard to predict.
- **Few new rules.** Players need one sentence to understand it. Everything else is pieces they know.

### Why it is hard (the 12 points in `LEVEL-DESIGN.md`)

| Point | How wrapping gives it |
| --- | --- |
| 1. Light the player can't picture | A slanted beam that crosses one or two seams lands far from where it seems to point. A prism's colours each cross a different edge. |
| 2. Colours that change | A prism fan wraps: each colour comes back through another side, on its first or its second lap. |
| 3. One piece, two beams | The same beam meets the same piece again on its next lap (a glass block nudging a beam twice, a prism hit by its own wrapped colour). |
| 4. An open board | With no edge, every cell can be reached from four sides. Walls outline nothing, because there is always a way round. |
| 5. A step that looks like a step back | The right move often sends light away from every ring (Turn Your Back). |
| 6. A tempting route that fails | The direct route exists but brings too much, a wrong colour, or trips a sensor; the long route round the back is the one that works. |
| 8. Exact amounts | Every crossing halves the light: a ring's `required` tells how many seams the light may cross (½, ¼, ⅛). |

### Why half the light at each crossing

Without a loss, a slanted beam on a torus goes round for ever and passes near almost every cell, so rings would fill by accident and extra solutions would be everywhere. Halving makes stray light fade after a few laps, keeps the trace short, and gives clean amounts to count, as in Echo.

## Where it sits

- `galaxies.json`: `loop`, colour `#7fe8d8` (teal), opens after **7** lit worlds of Beams, placed above Beams on the universe map.
- First world **Wraparound** (`wraparound`), parent **Prisms**, with glass as its extra piece. It may use mirrors, splitters, filters, glass and prisms. It is a bridge world like Echo's Mirror Box: its galaxy's idea is the board rule, so each level only has to use pieces it knows.

## Wraparound: the levels

Ordered from easy to hard. Effort and layouts from `npm run level -- check`.

| # | Level | Idea | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- |
| 1 | Round the Back | Tutorial: the short way to the ring is walled off; turn the beam away and it comes in from the other side. | 1 | 1 | trivial |
| 2 | Corner Pocket | The ring sits in a pocket that opens onto the edge; one mirror at 30° sends the beam across the seam into it. | 1 | 1 | trivial* |
| 3 | Two Seams | A slanted beam crosses two seams (¼ of the light) to reach a ring; sensors spoil the direct and one-seam routes. | 1 | 3 | trivial* |
| 4 | Needle's Eye | A slit behind the laser, a little off the beam: two glass nudges, on either side of the seam, must add up. | 2 | 18 | trivial* |
| 5 | Spectrum Loop | One prism, three strict colour rings, each on a wrapped lap of its colour (red on its second lap). | 1 | 1 | 37 (medium) |
| 6 | Turn Your Back | The rings sit next to the light, but it has to arrive from the far side: a mirror sends it away, a prism behind the seam fans it onto them. | 2 | 1 | 103 (hard, **bar met** with `--deep`) |
| 7 | Next Door | The blue ring sits right beside the laser; a prism sends blue the long way, and a pane of glass far off sets it on its course back. | 2 | 1 | 146 (hard, **bar met** with `--deep`) |
| ☾ | Sunrise from Below (shadow) | The sun shines up, away from the screen; its light comes back in at the bottom. | 2 | – | easy |

\* The effort model does not know about wrapping: it rates any 15° turn as foreseen, even when the beam then crosses one or two seams, and it misses glass sums (see `DIFFICULTY.md`). Levels 2–4 are meant as the gentle part of the world, but they are probably harder than "trivial" for real players. Their ratings in a playtest are the first thing to collect.

## Engine changes

- `core/tracer.ts`: `BoardEdges` gains `'wrap'`; the border's interaction re-emits the ray on the opposite side with `WRAP_TRANSMITTANCE` (0.5), handling corners.
- `level/schema.ts`, `validate.ts`, `worlds.ts`: `edges` may be `"wrap"`.
- `level/design.ts`, `scripts/level.mjs`: `show` and `pieces` describe the wrapped border.
- `render/renderer.ts`, `theme.ts`: a wrapped border is drawn as a dashed teal seam with a notch at every row and column on both sides, so the eye can carry a beam across. `ui/gameScreen.ts` passes the board's edge rule instead of a mirror flag.
- `tests/optics.test.ts`: light wraps through a side and through a corner at half power, and light going round for ever fades out.

## Orbit: the levels

Second world, `orbit`, parent **Wraparound**, bringing in the black hole again as its own piece: black holes on a wrapped board. It may also use mirrors, splitters, filters, glass and prisms. Its idea in one sentence: a black hole by the seam pulls light on both sides of it, and wrapped light comes back on its next lap to be pulled again, so neither the bend nor the lap can be pictured (points 1 and 2, often 3).

Ordered from easy to hard. Effort and layouts from `npm run level -- check --deep`.

| # | Level | Idea | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- |
| 1 | Over the Edge | Tutorial: the ring needs light that crossed a seam; a hole on the far side of the seam bends the beam onto it. | 1 | 2 | 9 (easy) |
| 2 | Three Lights | Red, green and blue lasers; one mirror where the green and blue beams cross serves both, and a hole in the corner pulls red across two seams. Glass and a filter are decoys. | 2 | 1 | 79 (medium, just below the bar) |
| 3 | Shared Pull | One hole bends a red and a blue beam, each across a seam. A sensor spoils a route with glass instead of the hole. | 2 | 3 | 83 (hard, **bar met**) |
| 4 | Parting Ways | A yellow laser: the prism parts red and green, and each colour goes round a different seam to its ring; the hole bends both. | 2 | 2 | 82 (hard, **bar met**) |
| 5 | Homecoming | The red ring sits right beside the prism, but red reaches it only after two seams and the pull of a hole in the corner. | 2 | 1 | 110 (hard, **bar met**) |
| 6 | Long Shot | The laser fires at a slant and its beam crosses the whole board; the prism has to catch it on a later lap, behind the laser. | 2 | 1 | 127 (hard, **bar met**) |
| 7 | Unmixed | A magenta laser on a tall board: red goes round to the far side, blue reaches its ring only on a late, faint lap. | 2 | 2 | 155 (hard, **bar met**) |
| 8 | Double Star | A fixed hole by the seam and a second one from the tray share the prism's rainbow; without either hole, no ring gets its clean colour. | 2 | 1 | 94 (hard, **bar met**) |
| ☾ | Lens Behind the Seam (shadow) | The screen is behind the two suns; their light goes round the board and a heavy hole focuses it on the way. | 1 | 1 | easy |

The black hole's pull reaches across a wrapped seam: on a wrapped board the tracer adds a copy of each hole's field one board over on every side whose reach overlaps the board (`core/tracer.ts`), so light near one edge is pulled by a hole by the opposite edge and can be swallowed there too. `tests/optics.test.ts` covers it. Wraparound has no black holes, so its levels are unchanged.

As for Wraparound, the effort model knows nothing about wrapping; here most of the effort comes from the prism and the hole, which it already counts as light that can't be pictured. Ratings from a playtest are the next thing to collect.

## Lattice: the levels

Third world, `lattice`, parent **Wraparound**, bringing in the grating again as its own piece (it was introduced in *Spectra* in Beams, on another branch). A grating's side beams leave at angles nobody can picture, and on a wrapped board each colour crosses its own seams before it lands: points 1 and 2 at every step. Its levels may also use mirrors, splitters, filters, glass and prisms.

Ordered from easy to hard. Effort and layouts from `npm run level -- check --deep` for the hard ones.

| # | Level | Idea | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- |
| 1 | Rainbow Return | Tutorial: a green ring that only the grating's wrapped side beam reaches. | 1 | 1 | 35 (medium) |
| 2 | Off by a Hair | A green side beam passes the ring by a hair; a pane of glass in another beam shifts it there. | 2 | 2 | 46 (medium; the model misses glass shifts) |
| 3 | Two Laps of Red | A yellow laser; the ring needs red on two laps (⅙ + 1⁄12), which only one mirror and grating give. Point 8. | 2 | 1 | 108 (hard, **bar met**) |
| 4 | Over Your Shoulder | The blue ring is right behind the laser: a mirror at the far end sends the light away, the grating brings blue round. | 2 | 3 | 112 (hard, **bar met**) |
| 5 | Four Corners | Two strict rings, green and red, served by a grating and a mirror in the corner where light from two seams meets. | 2 | 1 | 174 (very hard, **bar met**) |
| 6 | Nothing but Blue | A prism brings all the blue but spoils the ring with green; a grating just before it throws the green away. Points 1, 2 and 9. | 2 | 1 | 213 (very hard, **bar met**) |
| ☾ | Cyan Twins (shadow) | The screen faces away from the laser; two cyan dots come round the board, and a shade keeps the white beam off. | 2 | 1 | 43 (medium) |

## What comes next in Loop

Ideas for the following worlds, each a combination like Echo's:

- **Interference of laps** (wrap + splitters): a splitter on a closed loop sends part of the light round again and again; rings that need ¾ or ⅝ of the light ask the player to add up laps. Point 8.
- **Polar loop** (wrap + polarizers): each lap passes the same polarizer again, so amounts follow cos² twice. Points 3 and 8.
- **Mixed borders** (a later rule): some sides wrap and some reflect, shown by the seam or the silver frame. Only once players know both rules well.

Before building more, collect a few ratings of Wraparound (Settings → Playtest data) and, if wrapped slanted beams prove hard as expected, teach the effort model that light crossing a seam is not foreseen (`src/level/effort.ts`, with the ratings test).
