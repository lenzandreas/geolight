# Echo: notes on its worlds

Echo's board rule is `"edges": "mirror"`: light that reaches the border bounces back with half its power (`docs/LEVELS.md`). Its first four worlds, *Mirror Box*, *Funhouse*, *Infinity Room* and *Colour Box*, came before these notes; this page starts with the fifth.

## Return to Sender: the levels

Fifth world, `returntosender`, deepening **Infinity Room** (no piece of its own; every piece up to lenses, prisms, gratings and black holes). Its idea in one sentence: every answer uses one piece twice. The light leaves the piece, bounces off the border and comes back to the same piece, which then sends it somewhere nobody expected (points 1, 2 and 3 of `docs/LEVEL-DESIGN.md`, often 5: the rings sit on the side the light came from, so the first move seems to send the light away from them).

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

How the levels were found: the idea came first, then a scan of placements traced the light and kept only rings that light could fill after passing the same piece twice (a ring's light history through the segments' `parent` links), and `check` decided. Strict colours and small rings (`"radius": 0.1`–`0.2`) close the other layouts; no level has a wall.
