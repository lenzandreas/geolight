# Loop: a galaxy with wrapped edges

Its worlds are *Wraparound*, *Orbit*, *Lattice*, *Quasar*, *Overlap* and *Roundabout*; ideas for more are at the end.

## The idea

The board has no end. Light that leaves one side comes back in at the same place on the opposite side, still going the same way, with half its power. Light that leaves through a corner comes back through the opposite corner. The board is a torus (`"edges": "wrap"`).

Echo makes the border a mirror; Loop makes it a door. Both are board rules, so Loop introduces no piece of its own: its worlds combine pieces the player already knows and the rule changes what those pieces can do.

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

- `galaxies.json`: `loop`, colour `#7fe8d8` (teal), placed above Beams on the universe map.
- First world **Wraparound** (`wraparound`), parent **Prisms**, with glass as its extra piece. It may use mirrors, splitters, filters, glass and prisms. It is a bridge world like Echo's Mirror Box: its galaxy's idea is the board rule, so each level only has to use pieces it knows.

## Wraparound: the levels

Ordered from easy to hard (`npm run level -- check <id>` gives each level's current effort and layouts).

| # | Level | Idea | Par |
| --- | --- | --- | --- |
| 1 | Round the Back | Tutorial: the short way to the ring is walled off; turn the beam away and it comes in from the other side. | 1 |
| 2 | Corner Pocket | The ring sits in a pocket that opens onto the edge; one mirror at 30° sends the beam across the seam into it. | 1 |
| 3 | Two Seams | A slanted beam crosses two seams (¼ of the light) to reach a ring; sensors spoil the direct and one-seam routes. | 1 |
| 4 | Needle's Eye | A slit behind the laser, a little off the beam: two glass nudges, on either side of the seam, must add up. | 2 |
| 5 | Spectrum Loop | One prism, three strict colour rings, each on a wrapped lap of its colour (red on its second lap). | 1 |
| 6 | Turn Your Back | The rings sit next to the light, but it has to arrive from the far side: a mirror sends it away, a prism behind the seam fans it onto them. | 2 |
| 7 | Next Door | The blue ring sits right beside the laser; a prism sends blue the long way, and a pane of glass far off sets it on its course back. | 2 |
| 8 | Seam Count | One prism, two strict rings: red has to cross two seams and green one, and each crossing halves the light. | 1 |
| 9 | Double Green | One prism and two green rings: green leaves it once, and its wrapped lap reaches the second ring. | 1 |
| 10 | Upstream | A slanted white laser, a prism and a red filter. The prism brings red to the ring on the beam's second lap, but green and blue wrap round onto two sensors: the filter belongs before the prism, not in front of the ring (points 1, 6 and 9). | 2 |
| 11 | The Other Half | A magenta laser and a pre-placed splitter to turn. The half it sends off the board crosses two seams and passes the same prism a second time; only that second fan reaches the red ring (points 1, 3 and 5). | 1 |
| ☾ | Sunrise from Below (shadow) | The sun shines up, away from the screen; its light comes back in at the bottom. | 2 |

The effort model does not know about wrapping: it rates any 15° turn as foreseen, even when the beam then crosses one or two seams. Levels 2–4 rate trivial or easy, and a player agreed (1 to 2 of 5, about 20 s each). Upstream (about 280 tries, 2 layouts) and The Other Half (about 340 tries, 1 layout) meet the bar; they close the world and form the head of its arrow-shaped constellation.

## Orbit: the levels

Second world, `orbit`, parent **Wraparound**, bringing in the black hole again as its own piece: black holes on a wrapped board. It may also use mirrors, splitters, filters, glass and prisms. Its idea in one sentence: a black hole by the seam pulls light on both sides of it, and wrapped light comes back on its next lap to be pulled again, so neither the bend nor the lap can be pictured (points 1 and 2, often 3).

Ordered from easy to hard.

| # | Level | Idea | Par |
| --- | --- | --- | --- |
| 1 | Over the Edge | Tutorial: the ring needs light that crossed a seam; a hole on the far side of the seam bends the beam onto it. | 1 |
| 2 | Three Lights | Red, green and blue lasers; one mirror where the green and blue beams cross serves both, and a hole in the corner pulls red across two seams. Glass and a filter are decoys. | 2 |
| 3 | Shared Pull | One hole bends a red and a blue beam, each across a seam. A sensor spoils a route with glass instead of the hole. | 2 |
| 4 | Parting Ways | A yellow laser: the prism parts red and green, and each colour goes round a different seam to its ring; the hole bends both. | 2 |
| 5 | Homecoming | The red ring sits right beside the prism, but red reaches it only after two seams and the pull of a hole in the corner. | 2 |
| 6 | Long Shot | The laser fires at a slant and its beam crosses the whole board; the prism has to catch it on a later lap, behind the laser. | 2 |
| 7 | Unmixed | A magenta laser on a tall board: red goes round to the far side, blue reaches its ring only on a late, faint lap. | 2 |
| 8 | Double Star | A fixed hole by the seam and a second one from the tray share the prism's rainbow; without either hole, no ring gets its clean colour. | 2 |
| ☾ | Lens Behind the Seam (shadow) | The screen is behind the two suns; their light goes round the board and a heavy hole focuses it on the way. | 1 |

The black hole's pull reaches across a wrapped seam: on a wrapped board the tracer adds a copy of each hole's field one board over on every side whose reach overlaps the board (`core/tracer.ts`), so light near one edge is pulled by a hole by the opposite edge and can be swallowed there too.

## Lattice: the levels

Third world, `lattice`, parent **Wraparound**, bringing in the grating again as its own piece (it is introduced in *Spectra* in Beams, on another branch). A grating's side beams leave at angles nobody can picture, and on a wrapped board each colour crosses its own seams before it lands: points 1 and 2 at every step. Its levels may also use mirrors, splitters, filters, glass and prisms.

Ordered from easy to hard.

| # | Level | Idea | Par |
| --- | --- | --- | --- |
| 1 | Rainbow Return | Tutorial: a green ring that only the grating's wrapped side beam reaches. | 1 |
| 2 | Off by a Hair | A green side beam passes the ring by a hair; a pane of glass in another beam shifts it there. | 2 |
| 3 | Two Laps of Red | A yellow laser; the ring needs red on two laps (⅙ + 1⁄12), which only one mirror and grating give. Point 8. | 2 |
| 4 | Over Your Shoulder | The blue ring is right behind the laser: a mirror at the far end sends the light away, the grating brings blue round. | 2 |
| 5 | Four Corners | Two strict rings, green and red, served by a grating and a mirror in the corner where light from two seams meets. | 2 |
| 6 | Nothing but Blue | A prism brings all the blue but spoils the ring with green; a grating just before it throws the green away. Points 1, 2 and 9. | 2 |
| ☾ | Cyan Twins (shadow) | The screen faces away from the laser; two cyan dots come round the board, and a shade keeps the white beam off. | 2 |

## Quasar: the levels

Fourth world, `quasar`, combining **Orbit** and **Lattice**: it brings no piece of its own, and every level uses a grating and a black hole (in the tray or pre-placed). Its idea in one sentence: a grating's side beams leave at angles nobody can picture, a black hole then bends them by an amount nobody can picture either, and the seams bring each colour back for another lap ("odd angles twice", the pattern players find hardest; points 1 and 2 at every step, with 4, 5 and 8). The board stays open: no level has a wall, and extra solutions are closed with strict colours, exact amounts and one sensor.

Ordered from easy to hard (effort from `npm run level -- check`; every level has a single winning layout except Close Behind, which has two).

| # | Level | Idea | Par | Effort |
| --- | --- | --- | --- | --- |
| 1 | Bent Rainbow | Tutorial: a fixed hole pulls one green side beam onto its ring; the player only places and turns the grating. | 1 | 51 |
| 2 | Neighbours | A pre-placed grating to turn and a hole to place: green and blue are pulled onto two rings side by side. | 1 | 49 |
| 3 | Feeding Time | A cyan laser. The hole has to sit right in the main beam and swallow it, so only the side beams go on (point 5); a sensor spoils the route that keeps it. | 2 | 76 |
| 4 | Before and After | A grating to turn and two holes from the tray: one bends the laser's beam before it reaches the grating, the other the colours after it. Three strict rings. | 2 | 127 |
| 5 | Close Behind | A fixed hole and one from the tray serve three strict rings of three colours; the placed hole sits behind the grating, next to the laser. | 2 | 86 |
| 6 | Second Lap | The blue ring needs 1/9 + 1/18: blue from two laps, which only a hole by the far seam gathers (point 8). | 2 | 98 |
| 7 | Shooting Star | The laser fires at a slant and its beam crosses the whole board lap after lap, so the grating could go almost anywhere; a hole gathers two laps of blue and green. | 2 | 558 |
| ☾ | Dark Centre (shadow) | The screen faces away from the laser. A grating sends two pairs of dots round the board, and the hole has to swallow the white beam that would light the middle. | 2 | 27 |

Only Before and After and Shooting Star meet the bar of 120 tries. Second Lap (98), whose ring needs light from two laps, may play harder than rated. Feeding Time is the step between the tutorials and the hard levels.

## Overlap: the levels

Fifth world, `laps`, deepening **Quasar** (no piece of its own; mirrors, splitters, filters, glass, prisms, gratings and black holes). Its idea in one sentence: every level has a ring that wants more of its colour than any one line can bring, so two or three lines of the same colour have to meet in it, and on a wrapped board they meet again only after crossing a seam, each with half its power (points 1, 2 and 8; 3 and 9 in two levels). A grating's two side lines, a prism's upper and lower fans, or two lasers' shares of one colour are what add up.

Ordered from easy to hard (effort from `npm run level -- check --deep`; all have a single winning layout except Clear the Way, which has two mirror-image ones).

| # | Level | Idea | Par | Effort |
| --- | --- | --- | --- | --- |
| 1 | Both Greens | Tutorial: a cyan laser and a grating. The ring needs both green side lines, one of them over a seam (1/6 + 1/12). | 1 | 46 |
| 2 | Green from Both | A yellow and a cyan laser cross; the grating at the crossing serves both (point 3), and the green ring needs a line from each laser. | 1 | 82 |
| 3 | Twice Round | A magenta laser, a mirror to turn and a prism: each ring takes its colour once from a short lap and once from a long one (¼ + ⅛). | 1 | 208 |
| 4 | Leftovers | Twist: a mirror turned flat behind the grating, looking away from every ring, sends what went straight through back for a second helping, and all three rings gain on lines they already have (1/12 + 1/72). Trap: the grating alone fills them to 91, 90 and 79 %. Points 5, 6 and 8. | 2 | 125 |
| 5 | Janus | Twist: the mirror works with both faces, green in front and blue behind (point 3). Trap: a cell away it steers green onto the empty ring just as well; both green rings are full and blue stops at 83 %. | 2 | 158 |
| 6 | Meeting Again | White light and a grating: the green ring needs two lines (1/9 + 1/18), and the blue ring two that have crossed a different number of seams (1/9 + 1/36). | 1 | 42 |
| 7 | Where Rainbows Meet | A prism splits the beam into an upper and a lower fan; over the top and under the bottom edge the two blues, and the two reds, meet again. | 1 | 211 |
| 8 | Reunited | Twist: a splitter's two halves meet again in one grating, each over its own edge and from its own side, and each ring adds a line from each half (points 1 and 3). Trap: the grating straight in the beam fills the green ring and leaves red at 42 %. | 2 | 196 |
| 9 | Out of Thin Air | Twist: a white ring that white light never reaches; red, green and blue come from three sides (point 2). The grating stands in the prism's green line alone. Trap: the prism alone brings all the red and blue, only green is missing. | 2 | 247 |
| 10 | Three Reds | Yellow light: the green ring needs two lines, the red ring three. | 1 | 185 |
| 11 | Clear the Way | A white laser, a grating and a mirror. The two greens meet on the far row; the blue ring sits in the white beam, so the mirror has to send the white away, and its light then adds blue laps (point 9). | 2 | 232 |
| 12 | Yellow Laps | A yellow laser and a grating: two red laps have to cross on the red ring (1/6 + 1/12), while the same grating puts one green line on the green ring. Added later; easier than its place at the end suggests. | 1 | 51 |
| bonus | Point of Attraction | Twist: one hole bends three lines at once: two blue ones that pass it in opposite directions and reach their ring from above and from below, and a late lap of the beam that lands on the green ring. Trap: the grating alone brings green to 83 % and no blue at all; another spot for the hole, with the grating turned a step, fills blue and leaves green at 94 %. Points 1, 2 and 8. | 2 | 414 |
| bonus | Whole Again | Twist: the second grating undoes the first. Turned the same way, it brings red and green back side by side, just beside the beam they came from, onto a ring that wants equal shares (points 1, 2 and 11). Trap: the second grating turned a step further fills the yellow ring as well, but green stops at 52 %. | 2 | 777 |
| ☾ | Side by Side (shadow) | A green and a blue dot next to each other, far from where the beam starts. | 1 | 32 |

Later additions: Leftovers, Janus, Reunited, Out of Thin Air and the two bonus levels were found by a search over random boards that asks for the twist first (which light has to feed which ring) and for a single layout second; it is not in the repository. Lines that only graze a ring were ruled out for Janus. Point of Attraction and Whole Again are dead ends of the constellation, beside the start: they lead nowhere and may be much harder than what surrounds them.

Sums of splitter laps (½ + ⅛ + …) make weak levels here: they are easy to picture, and placements that ignore the lap usually win. That is why the sums come from gratings and prisms.

## Roundabout: the levels

Sixth world, `roundabout`, after **Wraparound**; it brings in the colour mirror. Its idea in one sentence: what a piece lets past goes round the board and meets the same piece again from behind, with half its power, so every colour takes its own exit after its own number of laps (points 2, 3 and 8, often 5). Pieces turn in steps of 45°, so every beam runs along a row or a column and can be thought through.

| # | Level | Twist | Trap | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Once Round | The laser looks out of the board; its light comes back from below, and the magenta ring is fed from a splitter behind the laser's back. | Colour mirror and splitter one row higher: two rings are full, the last green one stops at 92 %. | 3 | 1 | 4 |
| 2 | Toll Road | Red needs the door. Green, sorted out on the other side of the edge, pays for it. | Red turned the wrong way: the door is open, but red goes round the edge to its ring and has only half (54 %). | 3 | 1 | 48 |
| 3 | No Entry | A colour mirror turned flat against the light is a gate: blue drives through, green is thrown back into the splitter and leaves round the edge. | The green mirror at a slant, to send green off to its ring: the green ring stays dark and blue is spoiled. | 3 | 1 | 78 |
| 4 | Trading Places | Two colour mirrors swap red and blue twice, and the edge brings each colour to the other's side. | The two colour mirrors swapped: all four rings get light, every one the wrong colour. | 4 | 1 | 30 |
| 5 | The Scenic Route | The colour mirror takes blue out of the light that goes round, so what comes back is yellow. Two splitters side by side have to share what is left. | The colour mirror turned the other way: yellow is full, blue stops at 92 % and white at 74 %. | 4 | 1 | 34 |
| 6 | Both Ways Round | A flat mirror sends light back through the splitter, so half of it goes round the other way: both colour mirrors are hit from two sides, and the green one feeds two rings. | The splitter turned the other way: two rings are full, the green one on the left has only half (54 %). | 3 | 1 | 43 |
| 7 | Small World | One mirror is met three times: on the way out, by light that comes back from below, and by blue that the colour mirror throws back. The last ring adds up blue from two sides. | The same pieces with the mirror and its splitter swapped: the door is open, two rings are full, the blue one stops at 72 %. | 4 | 1 | 32 |
| bonus | Dead End | All four pieces stand in one column. A colour mirror and a mirror, both turned flat, throw the light back through the two splitters, and the echo brings the last share. | Every way without the flat mirror at the end: the blue ring stops at 86 %. | 4 | 1 | 7 |
| ☾ | Traffic Lights (shadow) | The laser looks away from the screen; its light comes back in from the other side and is sorted from the bottom up. | — | 3 | 1 | 1 |

None of them meets the bar of 120 tries. For Trading Places and The Scenic Route `check` runs out of time before it has counted the layouts; the single one was counted with a search that is not in the repository. The model takes a wrapped beam for a foreseen one and only knows of amounts that they can't be seen in advance, so the numbers are rather low.

## Ideas for more worlds

- **Polar loop** (wrap + polarizers): each lap passes the same polarizer again, so amounts follow cos² twice. Points 3 and 8.
- **Mixed borders** (a later rule): some sides wrap and some reflect, shown by the seam or the silver frame. Only once players know both rules well.

The ratings of eleven levels on wrapped boards do not show that crossing a seam is hard in itself: with a rule for it the effort model agrees with them no better (`docs/DIFFICULTY.md`). What makes such levels hard is odd angles and glass shifts, as elsewhere.
