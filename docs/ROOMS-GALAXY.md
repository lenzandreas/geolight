# Rooms: a galaxy of large, planned levels

Seven worlds: **Halls**, **Locked Doors**, **Moving House**, **Wings of Colour**, **House of Prisms**, **Chain Reaction** and **Secret Passages**. The galaxy opens from *Spectrometer*, the last world of Beams.

## The idea

Large boards divided by walls into rooms. Light enters the first room and has to be guided from room to room through doorways, past locked doors and up to rings spread across the building. Inside a room the light is easy to picture (mirrors and splitters, coarse angles), so placing a piece is not trial and error. What makes a level hard is the **plan**: which route, which room gets which piece, how much light each wing gets, and what has to be done first.

Every other galaxy gets most of its difficulty from points 1–2 of `LEVEL-DESIGN.md` (light nobody can picture). Rooms sets those aside on purpose and builds on the points the effort model does not measure:

| Point | How rooms give it |
| --- | --- |
| 3. One piece, two beams | A splitter or mirror in a doorway serves two rooms at once; the tray is too small to serve them separately. |
| 5. A step that looks like a step back | The beam has to leave the room with the ring, light a photocell in another wing, and come back through the door it opened. |
| 6. A tempting route that fails | The short route through the nearest doorway reaches the ring, but leaves too little light, too few pieces or the wrong colour for the rooms further on. |
| 8. Exact amounts | One laser feeds the whole building: every split halves a wing's share, and each ring states what it needs. Light is a budget. |
| 9. Throwing light away | A sensor in a corridor means the beam must not pass through it, so it takes the long way round. |
| 10. Order and dependence | Gates open only while their photocell is lit; the light spent on the cell is missing elsewhere. |

### Walls vs. point 4 ("an open board")

Point 4 warns that walls and corridors give the path away. Here they are the theme, so the rule changes scale: **the rooms are open, the building is not**. Each room is empty and wide (about 5×4 to 7×6 cells) with several pieces that could go anywhere in it. The walls set out a graph of rooms with **more than one way through it**: doors on two or three sides, loops in the floor plan, and wings that can be reached two ways. A floor plan that has only one route is a corridor, and corridors are easy.

## Pieces and level features

- **Doorways**: gaps in walls. **Slits**: narrow doors a slanted beam can't pass. **Gates + photocells**: locked doors.
- **Sensors**: rooms or corridors the light must stay out of.
- **`free` pre-placed pieces**: "furniture" the player may carry from one room to another (no tray refill): the mirror in the hall is needed more in the cellar.
- **Fibres** link rooms that are not neighbours, so the floor plan is a true graph (below).
- **15° turns** as elsewhere, except in Chain Reaction and Secret Passages (45°). Rooms are wide, so a slanted beam adds some geometry to each room, but the plan stays the main puzzle.

Gates have no memory: a gate that stayed open once lit would make the result depend on the order of moves and not only on the board.

### Fibres

A fibre is a pair of fixed ends that the level places; an end may be turnable (`"lock": "rotate"`) so the player aims what comes out. It works both ways and loses nothing. `LEVELS.md` has the format.

The strategic point is that a fibre **adds up** what goes into its mouth: beams that went separate ways come out as one. That makes amounts the planning problem (points 3 and 8): what share of the light to send into the fibre, and by which routes.

## Forgetting and rediscovering pieces

The galaxy starts with a **reduced palette**: mirror, splitter, filter, plus the level features. Pieces whose light can't be pictured (prism, grating, lens, black hole, hot plate, frosted glass, glow stones) are "forgotten". Later worlds **rediscover** one piece each in a strategic role, not as an angle puzzle:

- **Colour mirror**: sorts one beam into wings by colour.
- **Polarizer**: a dimmer that sets each wing's share exactly (cos² amounts).
- **Prism**: one beam becomes three coloured beams, used with exact amounts and strict rings.

This is a design rule only, kept by the trays: the rule *which pieces a world may use* (`LEVELS.md`) allows every piece the parents know, and `npm test` does not check the palette.

## The worlds

```
        Halls
       /     \
Locked Doors  Moving House
       \     /
   Wings of Colour
     /        \
Chain Reaction  House of Prisms

(Secret Passages also opens from Wings of Colour.)
```

1. **Halls** (bridge, first world): mirrors and splitters, doorways, slits, fibres. Route and light budget.
2. **Locked Doors**: gates and photocells, and the rediscovered **polarizer**: a dimmer that pays a key exactly what it needs. Order, and light spent on keys.
3. **Moving House**: `free` furniture to carry between rooms. Allocation: which room gets the one piece that two rooms want.
4. **Wings of Colour** (merges 2 and 3): filters and the rediscovered **colour mirror**. A colour budget per wing.
5. **House of Prisms** (after 4): the rediscovered **prism**, one house whose rooms change their wishes.
6. **Chain Reaction** (after 4, beside 5): doors whose keys lie behind other doors. Pure planning, in steps of 45°.
7. **Secret Passages** (after 4): fibres used backwards, both ways at once and from behind. Smaller houses, in steps of 45°.

Difficulty: each world opens at about 2–3 of 5 and ends at 4–5; the last levels of the galaxy are among the hardest in the game.

## Display

At 24×16 cells a phone in landscape shows the whole board with cells of about 20 px or less, but pieces need about 40 px to be dragged by touch. So the board has a free camera, on every level that does not fit:

- **Zoom** with a pinch, or the mouse wheel (or a touchpad pinch) on the empty board, around the fingers or the cursor. Over a piece the wheel turns the piece. The closest view gives cells of 72 px; the furthest shows the whole board. A level whose whole board already gets cells of about that size doesn't zoom at all.
- **Pan** by dragging the empty board (one finger or the mouse), or with a sideways touchpad scroll. The view can't leave the board.
- **Edge scrolling:** a piece dragged near the edge of the view scrolls the view that way, faster the closer it is, so pieces can be carried anywhere.
- **Overview** button (top left, while zoomed in) or Escape glides back to the whole board.
- **Rooms:** a large rooms level (cells under 36 px for the whole board) opens on the floor plan; a tap on a room glides into it, framed with its walls, doorways and a strip of the rooms next door.
- A tap on a tray piece places it near the middle of the view.
- On short landscape screens (height under 500 px) a rooms level puts the tray in a column at the side, so the board gets nearly the full height.
- The board keeps its orientation while zoomed (a turned board on a tall screen stays turned).

**No amounts on the doorways.** The game doesn't label how much light passes a doorway: that would give away the shares, one of the main sources of difficulty (point 8). The rings' meters show whether a share was enough; the room tool reports the amounts for the designer.

## Leaving a level half done

A rooms level (`isRoomsLevel`, see `LEVELS.md`) keeps its board when left, across reloads too (`src/game/boardSaves.ts`, local storage key `geolight.boards`, at most 30 boards). It keeps the pieces, the hints used and the play-time stats, so stars and the playtest log stay honest. Opening the level again puts the board back with a fresh undo history; a piece that no longer fits (the level has changed since) goes back to the tray, or to its own place. A win, an empty board or resetting progress forgets it. Other levels don't keep their board.

## Solvers and testing

The usual tools don't fit levels of this size:

- **The exact solver doesn't reach.** It grows about 300× per tray piece and proves nothing beyond 2 pieces on a 22×14 board in 2 minutes. Its hunt can miss shortcuts.
- **Searching room by room isn't exact either.** One open room of 7×7 has about as many layouts as a whole small board, and the choices multiply from room to room. The room search below proves "no win with up to 3 pieces" in under a minute; each piece more costs about 50 times as much.
- **The effort model doesn't apply.** It scores light nobody can picture (points 1–2), which this galaxy avoids, and knows little of amounts and nothing of dependence, which it is built on. Its bar (120 tries) and its advice ("make the light harder to picture") mean nothing here.

So the testing for this galaxy is:

1. **The cheap checks** (`tests/rooms.test.ts`): every rooms level parses, is unsolved at the start and is won by its solution. The checks every level gets apply too.
2. **`npm run level -- rooms <id | file.json> [--ms N] [--per-room K]`** (`src/level/rooms.ts`):
   - draws the **floor plan** (rooms by letter, doorways numbered; gaps of up to 3 cells in a wall line, gates and slits);
   - describes the reference solution's **plan**: how much light of which colour crosses which doorway, which way. Two solutions with the same plan differ only inside rooms;
   - **shortcuts**: a room-by-room search with a growing piece limit (1, 2, 3, … pieces), as long as time allows. "No win" is proof under its rules: at most 3 pieces per room, each room decided once, and no placed piece throwing light into a wall or off the board (light that a piece turns must end on a ring, a solar cell, a gate or another piece);
   - **other plans**: a beam search that adds one piece at a time and keeps the most promising boards, at most a few per plan so that different strategies survive. Every win it lists is real; it proves nothing.
3. **Playtests** are the real measure: the export (Settings → Playtest data) has each solve's active time and board changes, which ranked levels like ratings at 0.84.

What to aim for in a level: **one plan at par** (other layouts with the same plan are fine: they are geometry inside a room, not another strategy), no shortcut, and a tempting plan that fails (check it with `show --place`).

Rules that make this work:

- **Give each room several pieces.** Few pieces per room make a level easy to medium, however large the house.
- **Use slits as doors where the plan matters.** Through open doorways, slanted beams thread past sensors in ways no plan foresees. A slit only lets through a beam that meets its gap, which from a piece in a cell's centre means a straight or a 45° beam. No piece can stand in a slit.
- **If the search finds a shorter layout with the same plan, take it as the solution** (and take the spare piece out of the tray).
- **Don't trust a hunt that finds nothing.** A detour of several mirrors looks like no progress until its last mirror, so a greedy search drops it; it can even miss the reference solution.

## World 1: Halls

| # | Level | Idea | Points |
|---|---|---|---|
| 1 | Entrance Hall | Introduction: one laser shares ½, ¼ and ¼ across three rooms through two doors. Par 2. | 5, 8 |
| 2 | The East Wing | One laser feeds six rooms: ½ ¼ ⅛ ⅛, and an eighth pays the key before the door to the south-east opens. Trap: one splitter seems to serve both southern rooms, but the south-east ring then gets ⅛ (63 %). Par 5. | 5, 6, 8, 10 |
| 3 | Through the Wall | Fibre introduction: the east hall has no door and needs ¾ of the light, so ½ and ¼ must meet in the fibre's mouth. Trap: a plain half into the fibre. Par 4. | 3, 6, 8 |
| 4 | Guest Rooms | Two lasers, red and blue; each guest room needs its own colour, and the magenta ring in the middle needs both combined by a splitter. Par 4. | 3, 5, 8 |
| 5 | Night Shift | Exact shares (½ ¼ ⅛ ⅛) with nothing to spare, and a detour round a sensor. The straight beam reaches the strict red ring and spoils it. Doors are slits. Par 8. | 5, 6, 8, 10 |
| 6 | Grand Tour | Everything: key cell, gate, fibre, a red filter, five rooms. Par 5 (one mirror spare) plus turning the fibre exit. A deep `check` (25 min) finds no win with up to 4 tray pieces (no proof), and its layout count does not finish. | 3, 5, 8, 10 |
| Bonus | Three Eighths | Two rings want ⅜ each, which no single beam brings: ¼ and ⅛ have to meet on each of them. A splitter turned to a slant sends the second ⅛ up to the far ring. Par 4 (two mirrors spare). | 3, 8 |
| ☾ | Two Windows | Shadow level: two light patches on a screen, one through a slit, one by fibre. | — |

`check` ratings: Entrance Hall trivial, Guest Rooms medium (64), Grand Tour very hard (345); for this galaxy those numbers mean little (see testing above).

## World 2: Locked Doors (polarizer comes back)

A **polarizing door** is a fixed polarizer in a doorway: it passes only light that swings its way. Every reflection turns the light's axis α into −α, so the number of bounces on the way to a door matters, and a polarizer placed before or after a reflection makes the difference between all and nothing.

| # | Level | Idea | Points | `check` |
|---|---|---|---|---|
| 1 | The Polarized Door | Two polarizers let more light through a crossed door than one. | 5, 8 | easy (11) |
| 2 | Two Bounces | One bounce flips the light the wrong way; two slanted bounces don't. | 6, 11 | easy (11) |
| 3 | Key Behind Glass | The key sits behind a window; the polarizer must go after the splitter's reflection. | 6, 8, 10 | medium (64) |
| 4 | Opposite Windows | The window straight ahead is shut to reflected light; go round through the locked door instead. | 6, 10 | easy (29) |
| 5 | Enfilade | Three windows in a row: an extra polarizer in front of a window lets *more* light through (two 15° steps lose less than one 30° step). | 5, 8, 11 | easy (38) |
| 6 | Double Lock | One polarizer at 30° before a splitter serves two windows at 60° and 120°, thanks to the flip. | 3, 8, 11 | easy (41) |
| 7 | Particular Guests | Rings that count only light of one swing (strict `pol`); narrow doors (slits) allow no slanted tricks; a key on the far side. | 6, 8, 10 | medium (59) |
| 8 | Master Key | Three keys, two gates, two windows, one polarizer. | 3, 8, 10 | medium (118) |
| 9 | Swing Door | The splitter's reflection turns the swing over, so one polarizer before the split serves a key and a ring that want different swings. Trap: the polarizer set to the door's own 60° leaves the key at 0.094 of the 0.1 it needs. The second polarizer is a decoy. | 3, 6, 8, 11 | easy (12) |
| ☾ | Shutters | A crossed shutter and a locked door. | — | easy (19) |

## World 3: Moving House (furniture)

The tray is empty; mirrors, splitters and filters stand in the house as `free` pieces. Levels 3–6 share one house of six rooms whose tenants change their wishes (a sensor for a sleeping baby, a lock, a missing mirror), so the answer remembered from the level before stops working ("the sequel that breaks").

| # | Level | Idea | Points |
|---|---|---|---|
| 1 | Moving In | Carrying furniture (tutorial). | — |
| 2 | Swap | Splitter and mirror trade places. | 5 |
| 3 | Quiet, Please | A sensor in the middle room; the east room wants only red, so the filter must sit after the last split. | 6, 8, 10 |
| 4 | Short of Mirrors | One mirror is hit from two sides and serves two rooms. | 3 |
| 5 | Coloured Panes | The leftover light must be stopped before the sleeping cat: a red and a blue filter together stop everything. | 9, 11 |
| 6 | Night Nursery | The baby moved, the east door is locked: five pieces, exact shares. | 6, 8, 10 |
| 7 | Moving Day | The nursery with one mirror fewer: a splitter turns the beam and the fibre adds two beams up. | 3, 6, 8, 10 |
| 8 | House Call | The mirror that fills the hall ring at the start has to give up its place to a splitter, so that the light can reach the key next door and the locked back room. The hall ring wants 0.3, so a quarter is not enough for it. | 5, 6, 8, 10 |
| ☾ | Rearranged | Two windows from furniture. | — |

`check` does not model moving a `free` piece well (it counts few possible moves), so its effort numbers (2–24) are far too low here, and the layout counts do not finish.

## World 4: Wings of Colour (colour mirror comes back; merges 2 and 3)

| # | Level | Idea | Points | `check` |
|---|---|---|---|---|
| 1 | The Red Wing | A colour mirror sorts without losing anything. | — | trivial |
| 2 | Three Wings | The far white hall must be served first, by a long way round. | 5, 6, 8 | medium (55) |
| 3 | Repainting | Furniture: a colour mirror turned round merges red and blue for the magenta room. | 11, 12 | easy (17) |
| 4 | Colour Key | A window shuts out reflected blue, so blue goes round; green is the key. | 6, 8, 10 | medium (53) |
| 5 | Turning Colours | Mirror the whole beam first, then let the colour mirrors flip each colour into its window. | 6, 11 | easy (30) |
| 6 | Half of Everything | One splitter halves red and blue together (magenta) instead of two splitters. | 3, 8 | easy (18) |
| 7 | Making White | Three coloured lasers: split red and blue, merge them with turned-round colour mirrors into white and magenta. | 3, 8, 11 | very hard (768) |
| 8 | Open House | Everything: polarizing windows, a green key, furniture splitters, four colours. | 3, 8, 10, 12 | very hard (247) |
| 9 | Halves First | Split the white light before sorting it: the red mirror then leaves cyan in one arm and the green mirror leaves magenta in the other. Trap: sort first, and a room gets a whole colour while the others go without. | 6, 8 | medium (77) |
| Bonus | Spare Blue | No ring wants blue, so all of it pays the key, and what is left is already yellow. Trap: half of the white light for the key also opens the door, but leaves blue in the other half. | 6, 8, 10 | easy (19) |
| Bonus | Mixed Doubles | Red and blue meet on one splitter from two sides, so both its arms are magenta: one feeds the magenta ring, the red mirror sorts the other. | 3, 8 | easy (44) |
| ☾ | Stained Glass | A cyan and a red window. | — | — |

## World 5: House of Prisms (prism comes back)

`prismhouse`, deepening **Wings of Colour**. The prism comes back: one white beam becomes red, green and blue, each for its own room. A prism's fan is narrow (its three colours leave 10° to 25° apart), so it cannot aim colours at doors spread across a building; instead each fan lands in the rooms next to it, and the plan is about the white light *before* the prism: how much of it reaches the prism, which room gets the white that is left, and which colour pays a key. All seven levels share one house of four rooms (entrance hall, north gallery, south-west room, south-east hall), whose tenants change their wishes from level to level ("the sequel that breaks").

| # | Level | Idea | Points | `check` |
|---|---|---|---|---|
| 1 | Rainbow Room | Introduction: one prism sends red into the gallery, green stays in the hall, blue goes down into the south-west room. Par 1. | 1, 2 | medium (88), 1 layout |
| 2 | Half for the Hall | The south-east hall wants white: split first, the prism only gets the other half (⅙ per colour). Par 3. | 6, 8, 10 | hard (195) |
| 3 | The Gallery | The entrance hall wants white this time: the prism moves up into the gallery, and its blue goes down into the south-east hall. Par 2. | 5, 6 | medium (92), 1 plan (4 layouts) |
| 4 | Paid in Blue | The door to the south-east hall is a gate; the prism's blue pays its key in the south-west room while the white goes the long way round through the gallery. Par 4. | 8, 10 | hard (140) |
| 5 | Quiet Gallery | Someone sleeps in the gallery, so all the light goes down first and is split there; the prism fans its half out in the south-east hall. Trap: the split in the entrance hall, as before, wakes the gallery. Par 3. | 5, 6 | hard (145), 1 plan |
| 6 | Two Rainbows | Five strict rings: one prism cannot reach them all, so the white is split and each half gets its own prism. Par 4. | 3, 8 | very hard (279) |
| 7 | The Rainbow Key | Two Rainbows behind the gate: the first rainbow's blue pays the key that lets the second rainbow's blue in. Par 4. | 8, 10 | very hard (290) |
| ☾ | Green on the Floor | Shadow level: one green spot on the floor of the next room; where the prism sits along the beam decides which tile. | — | easy (26) |

`rooms`: no shortcut with up to 2 pieces in any level; for the par-4 levels a 5-minute search of 3 pieces (about 2.4 million boards each) finds none either, which is evidence, not proof. As in the other Rooms worlds the effort numbers mean little here; the prism steps are rated as unforeseen moves, the splitters and mirrors as foreseen ones.

## World 6: Chain Reaction (doors that wait for doors)

`chainreaction`, deepening **Wings of Colour**. The world is about strategy without trial and error, so nothing here has to be seen to be known: pieces turn in steps of 45° (`"rotationStep": 45`), every beam runs along a row or a column, and only mirrors, splitters, colour mirrors and one fibre are used. What is hard is the order: a door waits for a key, and the light for that key waits behind another door. All houses have six rooms (19×11); the tray holds exactly the pieces of the solution.

| # | Level | Twist | Trap | Par |
|---|---|---|---|---|
| 1 | After You | The right-hand laser opens its own door, then shines through it to open the other laser's. | All its light into its own lock: the door is open and nothing comes through. | 3 |
| 2 | The Wrong Door | The door that hides the alarm is also the way to the ring; the light turns off just before the alarm. | Split, light the key, let the rest run on: the key works and the alarm goes off. The other door is a decoy. | 5 |
| 3 | Better Left Shut | A key that gets too little light keeps its door shut, and the shut door swallows what would trip the alarm. | A mirror for the small key: the alarm is quiet, but the ring is left with a quarter (56 %). | 4 |
| 4 | Two-Faced | One mirror sends blue up into a lock and red, on its back, down into another. | A mirror for each job needs one more than there is. | 4 |
| 5 | Four Quarters | Half the light waits at the second door until a quarter by fibre opens it. | A chain of splitters along the first row makes eighths, and every target needs a quarter. | 5 |
| 6 | Spare Colours | Locks take any colour: one is paid in blue, which no ring wants, the other with half of all that is left. | Sort red from green first: a lock then takes a colour whole and its ring stays dark. | 5 |
| 7 | Last Things First | Three doors in a row, and the last key needs half the light, so the first split belongs to the last door. | Serve the nearest key first: the last one can then get a quarter at most (55 %). | 5 |
| 8 | Loose Change | A mirror turned flat sends light back through both splitters, which makes four amounts out of two splitters (½, ¼, ⅛, 1/16). | A chain of two splitters makes three amounts; one target is always left over. | 5 |
| 9 | Clockwork | Three doors, two lasers: the mirror that leads blue to the first lock is the one red meets at the very end, on its back. | Blue has its two mirrors in some other row: the first door opens, and red has no mirror left for its ring. | 5 |
| 10 | Once Round the House | The door beside the lamp has two locks, and the light has to pass through all six rooms to pay both. The first key cell stands in the doorway of its room, so the second one, in the same room, can only be reached through the cellar. | The first mirror and the first splitter swapped: both locks are paid, the door opens, and no light comes through. | 5 |
| 11 | Locked Out (bonus) | The key to red's door hangs behind that door. Blue goes round the back, through a door it pays itself; a mirror turned flat sends it back into the last splitter for one more ring. | The last splitter turned the other way: the key gets 57 %. Or the doorway right next to red's door: it is open and leads straight to the key, but leaves too few pieces for the rest. | 5 |
| ☾ | The Room Next Door | The door in the red window's own row is a decoy; one beam through the other door serves both windows. | — | 5 |

Each of the eleven levels has **exactly one solution** with its whole tray (in Locked Out the flat mirror may also stand further along its row; found by an exact search for straight-line boards, which is not in the repository), and none wins with a piece left out.

`check` confirms the parts it can reach: no win with up to 3 pieces except the par, and no other layout found, but from par 4 on its count does not finish. Its effort numbers for the first nine are 2 to 31 tries (trivial to easy), except Better Left Shut (130), so **only that one meets the bar of 120**. As in the other Rooms worlds that number says little: the model rates light nobody can picture, which is left out here on purpose, and does not see that a door is shut. A better hint at how tempting the wrong plans are: with doors and alarms taken away, Last Things First has 1584 winning layouts, Spare Colours 1142, Clockwork 1007; with them, one.

## World 7: Secret Passages (fibres from behind)

`secretpassages`, deepening **Wings of Colour**. Until now a fibre was a pipe: light in at one end, out at the other. Here it is a hidden passage. It starts behind the light's back, its exit is also an entrance, and light can go through it both ways at once (points 3, 5, 6 and 8). Pieces turn in steps of 45°; the houses are smaller than elsewhere (four rooms, 14×10 to 17×9), and some rooms are only there to be ruled out.

| # | Level | Twist | Trap | Par |
|---|---|---|---|---|
| 1 | Behind Your Back | A mirror sends light back into the splitter, which throws it into the passage next to the lamp. A second mirror has to catch it in the far room. | The splitter turned the other way: the near ring gets twice what it needs, the far one half (54 %). | 3 |
| 2 | Through the Cellar | The same trick in a room the light enters by a passage; the light that comes back goes down, not up, and is shared once more below. | The splitter turned the other way: the big ring is full, the two in the cellar room get half (54 %). | 3 |
| 3 | Return Ticket | The big ring needs a little more than the splitter's half. The colour mirror that sorts out red can send it back through the passage, and that makes up the rest. | Red simply sorted out: both small rings are full, the big one stops at 97 %. | 4 |
| 4 | In by the Exit | Two flat splitters in a row let a third of the light through, not a quarter, because it keeps bouncing between them; the rest goes back into the passage it came from. | One flat splitter and one at a slant: everything is full but one ring (81 %). | 4 |
| 5 | Door Money | The door takes half of all the light. A ring wants most of the rest, so the light for the room upstairs has to come from a mirror behind it. | The splitter turned the other way: door open, far ring full, near ring at 54 %. | 4 |
| 6 | Hold the Door | The light at the door can't open it. The half that has gone on through the passage sends some back, and that pays the key. | Key paid from the light at the door itself: the door opens, but its ring gets half (54 %). | 4 |
| ☾ | Light in the Attic | Two passages lead to the window; the colour mirror decides who takes which. | — | 3 |

`npm run level -- rooms` finds no win with fewer pieces than par in any level, and one plan at par in each (its rules are above). As in Chain Reaction, `check`'s bar of 120 tries doesn't apply to this galaxy.
