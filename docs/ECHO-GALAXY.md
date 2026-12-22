# Echo: notes on its worlds

Echo's board rule is `"edges": "mirror"`: light that reaches the border bounces back with half its power (`docs/LEVELS.md`). Its worlds are *Mirror Box*, *Funhouse*, *Infinity Room*, *Colour Box*, *Return to Sender* and *Whispers*; this page describes the last two.

## Return to Sender: the levels

World `returntosender`, deepening **Infinity Room** (no piece of its own; every piece up to lenses, prisms, gratings and black holes). Its idea in one sentence: every answer uses one piece twice. The light leaves the piece, bounces off the border and comes back to the same piece, which then sends it somewhere nobody expected (points 1, 2 and 3 of `docs/LEVEL-DESIGN.md`, often 5: the rings sit on the side the light came from, so the first move seems to send the light away from them).

What comes back is what a player can't picture. A grating's straight beam returns and is split again into a backward rainbow. A beam passing a black hole is bent once going out and once coming back, the other way. A prism's colour, handed back by a mirror or the border, is split a second time.

Ordered from easy to hard (effort from `npm run level -- check --deep`; every level has a single winning layout except Back Again, which has three).

| # | Level | Idea | Par | Effort |
| --- | --- | --- | --- | --- |
| 1 | Back Again | Tutorial: the green ring sits behind the prism, on the laser's side. Which colour comes home depends on where along the beam the prism stands. | 1 | 16 |
| 2 | Slingshot Home | A red and a blue laser, one black hole between their beams. On the way back the hole swaps them: red ends on the blue side and blue on the red side. | 1 | 16 |
| 3 | Coming Home | A yellow laser, a prism to turn and a hole: both rings sit right by the laser, and the hole pulls the returning colours home. | 1 | 70 |
| 4 | Crossing Back | A red and a blue beam cross once; a grating at the crossing serves both, and both rings are filled only by what their echoes make of it. | 1 | 91 |
| 5 | Both Ways | The grating's rainbow flies away from both rings; its straight beam comes back and the grating splits it again into a rainbow behind it. A mirror to turn steers the laser. | 1 | 101 |
| 6 | Prism Echo | A prism to turn and one mirror, which hands the prism's light back to it. Two small strict rings take only light that has been through the prism twice. | 1 | 328 |
| ☾ | Postcards Home (shadow) | Three dots on a screen beside the laser, some of which arrive only after the far wall sent them back. | 1 | 44 |

Coming Home is just below the bar (70 tries); Back Again and Slingshot Home are the tutorials. Slingshot Home probably plays harder than its 16 tries: the model counts one unforeseen move among few cells, but the swap is the surprise.

To design such a level, start from the idea and accept only rings that light fills after passing the same piece twice (a segment's `parent` links give its history). Strict colours and small rings (`"radius": 0.1`–`0.2`) close the other layouts; no level has a wall.

## Whispers: the levels

World `whispers`, deepening **Mirror Box** (mirrors, splitters and the polarizer). Its idea in one sentence: a polarizer in front of the border is a volume knob for the echo. The bounce turns the light's axis α into −α, so on the way back the same polarizer lets through all of it at 0° and 90°, a quarter at 30° and nothing at 45°. The way out isn't touched, only the answer is (points 3, 6, 8 and 11).

The game draws polarization marks along the beams only on boards with a polarizing cube, so here players read the axis from the lasers, the polarizers and the marks on the rings.

| # | Level | Twist | Trap | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Hush | The polarizer goes where no ring is, to silence what comes back. | At 0° the polarizer changes nothing: the ring is full and the alarm still trips. | 1 | 1 | 0 |
| 2 | In One Ear | The echo off the ceiling has to be stopped before it is shared out. | The splitter fills both rings at once, and the ceiling's echo trips the alarm. | 2 | 1 | 1 |
| 3 | Good Echo, Bad Echo | Two echoes from one laser: one fills the rings, the other has to go. The first polarizer sets the axis the second one works against. | Both rings are full with one polarizer; the second at 30° still leaves a quarter, and the alarm hears it. | 2 | 1 | 1 |
| 4 | Pass It On | Three rings, three axes: each comes from another number of bounces and polarizers. | The splitter turned the other way: two rings full, the last at 59 %. | 3 | 1 | 11 |
| 5 | Pin Drop | A reflection has already turned the light, so the polarizer that crosses it is not the one that crosses the laser. | The splitter alone fills both rings; a polarizer at the laser's own 30° still lets a quarter through to the alarm. | 2 | 1 | 64 |
| 6 | Second Voice | Both rings want 120° and are only reached by reflection, so the polarizer has to stand at 60°. | The polarizer at 120°, like the rings: both light up spoiled. | 3 | 1 | 77 |
| ☾ | Not a Word Below (shadow) | A splitter near the floor passes the echo on to a pixel that must stay dark. | Without the polarizer the picture is right but for that pixel. | 2 | 1 | 3 |

No level meets the bar of 80 tries; Second Voice is just below it. The model counts a polarizer as light a player pictures at once and doesn't measure amounts, on which this world is built, so the first three probably play a little harder than rated. For Second Voice `check` runs out of time before it has counted the layouts; the single one was counted with a search that is not in the repository.
