# Echo: notes on its worlds

Echo's board rule is `"edges": "mirror"`: light that reaches the border bounces back with half its power (`docs/LEVELS.md`). Its worlds are *Mirror Box*, *Funhouse*, *Infinity Room*, *Colour Box*, *Return to Sender* and *Whispers*; this page describes the last two.

## Return to Sender: the levels

World `returntosender`, deepening **Infinity Room** (no piece of its own; every piece up to lenses, prisms, gratings and black holes). Its idea in one sentence: every answer uses one piece twice. The light leaves the piece, bounces off the border and comes back to the same piece, which then sends it somewhere nobody expected (points 1, 2 and 3 of `docs/LEVEL-DESIGN.md`, often 5: the rings sit on the side the light came from, so the first move seems to send the light away from them).

What comes back is what a player can't picture. A grating's straight beam returns and is split again into a backward rainbow. A beam passing a black hole is bent once going out and once coming back, the other way. A prism's colour, handed back by a mirror or the border, is split a second time.

Ordered from easy to hard (effort from `npm run level -- check --deep`; every level has a single winning layout except Back Again, which has three).

| # | Level | Idea | Par | Effort |
| --- | --- | --- | --- | --- |
| 1 | Back Again | Tutorial: the green ring sits behind the prism, on the laser's side. Which colour comes home depends on where along the beam the prism stands. | 1 | 19 |
| 2 | Slingshot Home | A red and a blue laser, one black hole between their beams. On the way back the hole swaps them: red ends on the blue side and blue on the red side. | 1 | 14 |
| 3 | Coming Home | A yellow laser, a prism to turn and a hole: both rings sit right by the laser, and the hole pulls the returning colours home. | 1 | 77 |
| 4 | Crossing Back | A red and a blue beam cross once; a grating at the crossing serves both, and both rings are filled only by what their echoes make of it. | 1 | 87 |
| 5 | Both Ways | The grating's rainbow flies away from both rings; its straight beam comes back and the grating splits it again into a rainbow behind it. A mirror to turn steers the laser. | 1 | 200 |
| 6 | Prism Echo | A prism to turn and one mirror, which hands the prism's light back to it. Two small strict rings take only light that has been through the prism twice. | 1 | 362 |
| ☾ | Postcards Home (shadow) | Three dots on a screen beside the laser, some of which arrive only after the far wall sent them back. | 1 | 36 |

Both Ways and Prism Echo meet the bar of 120 tries, Coming Home and Crossing Back don't; Back Again and Slingshot Home are the tutorials. Slingshot Home probably plays harder than its 14 tries: the model counts one unforeseen move among few cells, but the swap is the surprise.

To design such a level, start from the idea and accept only rings that light fills after passing the same piece twice (a segment's `parent` links give its history). Strict colours and small rings (`"radius": 0.1`–`0.2`) close the other layouts; no level has a wall.

## Whispers: the levels

World `whispers`, deepening **Mirror Box** (mirrors, splitters and the polarizer). Its idea in one sentence: a polarizer in front of the border is a volume knob for the echo. The bounce turns the light's axis α into −α, so on the way back the same polarizer lets through all of it at 0° and 90°, a quarter at 30° and nothing at 45°. The way out isn't touched, only the answer is (points 3, 6, 8 and 11).

The game draws polarization marks along the beams only on boards with a polarizing cube, so here players read the axis from the lasers, the polarizers and the marks on the rings.

| # | Level | Twist | Trap | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | One Way Only | The polarizer lets the light out in full and stops only its echo. | Both splitters without the polarizer: all three rings are full, and the echo trips an alarm. | 3 | 1 | 15 |
| 2 | Let Them Sleep | Two of the three rings live partly on echoes, so the polarizer may only stand where a stray echo and a ring's light cross. | All rings full without the polarizer, one alarm on. | 4 | 1 | 25 |
| 3 | Do Not Disturb | Half the light pays for the door. What comes back through the open door wakes the alarm, but the same echo feeds a ring behind it, so it has to be stopped between the two. | Door open, both rings full, alarm on. In front of the door the polarizer is too early: the light has yet to be split, and the echo gets past. | 3 | 1 | 20 |
| 4 | Behind Closed Doors | The key hangs in the splitter's other arm, and the light it lets past comes back from the wall into the alarm above. The polarizer belongs in front of that wall, where nothing asks for light. | Door open, both rings full, alarm on. | 3 | 1 | 26 |
| 5 | Double Negative | A bolted-down polarizer at 45° swallows the echo. A second one behind it, flat or upright, turns the light, and part of the echo comes home through both. | Without the second polarizer, or with it at 45° like in every level before: one ring stops at 56 %. | 3 | 2, the polarizer flat or upright | 17 |
| 6 | Second Voice | Both rings want 120° and are only reached by reflection, so the polarizer has to stand at 60°, and the upper ring needs almost twice as much light as the lower one. | The polarizer at 120°, like the rings: both light up spoiled. | 3 | 1 | 141 |
| 7 | Pin Drop | A reflection has already turned the light, so the polarizer that crosses it is not the one that crosses the laser. Several echoes run at once, and the polarizer has to stand in the right one. | The splitter alone fills both rings; a polarizer at the laser's own 30° still lets enough through to the alarm. | 2 | 1 | 227 |
| 8 | In One Ear | The same two polarizers with a splitter behind them that also serves the door's key and a ring. The echo that comes home has to add to another one, and the light on its way out may lose no more than half. | The polarizer elsewhere: the door is open and everything but one ring is full, which stops at 73 %, or at 91 % with the polarizer in the splitter's other arm. | 4 | 2, the polarizer flat or upright (own search) | 5 |
| ☾ | Not a Word Below (shadow) | A splitter near the floor passes the echo on to a pixel that must stay dark. | Without the polarizer the picture is right but for that pixel. | 2 | 1 | 3 |

Second Voice (with `check --deep`) and Pin Drop meet the bar of 120 tries. The others don't: the model counts a polarizer as light a player pictures at once, and of the amounts on which this world is built it only knows that they can't be seen in advance, so they probably play a little harder than rated. For Let Them Sleep and In One Ear `check` runs out of time before it has counted the layouts; they were counted with a search that is not in the repository.
