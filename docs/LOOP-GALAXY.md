# Loop: a galaxy with wrapped edges

Proposal and first build. The galaxy and its first world, *Wraparound*, are playable; the worlds after it are ideas.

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
- First world **Wraparound** (`wraparound`), parents **Prisms** and **Through the Glass**. It may use mirrors, splitters, filters, glass and prisms. It is a bridge world like Echo's Mirror Box: its galaxy's idea is the board rule, so each level only has to use pieces it knows.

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
| ☾ | Sunrise from Below (shadow) | The sun shines up, away from the screen; its light comes back in at the bottom. | 2 | – | easy |

\* The effort model does not know about wrapping: it rates any 15° turn as foreseen, even when the beam then crosses one or two seams, and it misses glass sums (see `DIFFICULTY.md`). Levels 2–4 are meant as the gentle part of the world, but they are probably harder than "trivial" for real players. Their ratings in a playtest are the first thing to collect.

## Engine changes

- `core/tracer.ts`: `BoardEdges` gains `'wrap'`; the border's interaction re-emits the ray on the opposite side with `WRAP_TRANSMITTANCE` (0.5), handling corners.
- `level/schema.ts`, `validate.ts`, `worlds.ts`: `edges` may be `"wrap"`.
- `level/design.ts`, `scripts/level.mjs`: `show` and `pieces` describe the wrapped border.
- `render/renderer.ts`, `theme.ts`: a wrapped border is drawn as a dashed teal seam with a notch at every row and column on both sides, so the eye can carry a beam across. `ui/gameScreen.ts` passes the board's edge rule instead of a mirror flag.
- `tests/optics.test.ts`: light wraps through a side and through a corner at half power, and light going round for ever fades out.

## What comes next in Loop

Ideas for the following worlds, each a combination like Echo's:

- **Orbit** (wrap + black holes): a black hole near the seam pulls a beam that has already wrapped; a beam can circle a hole and leave on another lap. Strong on points 1 and 11.
- **Interference of laps** (wrap + splitters): a splitter on a closed loop sends part of the light round again and again; rings that need ¾ or ⅝ of the light ask the player to add up laps. Point 8.
- **Polar loop** (wrap + polarizers): each lap passes the same polarizer again, so amounts follow cos² twice. Points 3 and 8.
- **Mixed borders** (a later rule): some sides wrap and some reflect, shown by the seam or the silver frame. Only once players know both rules well.

Before building more, collect a few ratings of Wraparound (Settings → Playtest data) and, if wrapped slanted beams prove hard as expected, teach the effort model that light crossing a seam is not foreseen (`src/level/effort.ts`, with the ratings test).
