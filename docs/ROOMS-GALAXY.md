# Rooms: a galaxy of large, planned levels

The galaxy is built, with six worlds. The first, **Halls**, is in `src/levels/halls/` (six levels and a shadow level). The prototype phase is over; the three prototypes became Halls levels. Decisions still open are marked **(decide)**.

## Decisions so far

- **Display**: overview + room focus (option A below).
- **Parent**: Spectrometer, the last world of Beams.
- **Forgetting**: a design rule only. No engine or notebook change; the galaxy's trays keep to pieces whose light can be pictured, and later worlds bring others back as their theme.
- **Angles**: 15° steps as everywhere else.
- **New mechanics**: fibres / relays, and saving a level half done. No latching gates.
- **Testing**: the room-aware check (below), plus playtest times.
- **Display**: seamless zoom (pinch, wheel, drag) for every level that does not fit, plus a tap on a room to glide into it.
- **Doorways show no amounts**: the planning labels gave away the shares a level is about (point 8), so they were removed.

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

Already in the engine:

- **Doorways**: gaps in walls. **Slits**: narrow doors a slanted beam can't pass. **Gates + photocells**: locked doors.
- **Sensors**: rooms or corridors the light must stay out of.
- **`free` pre-placed pieces**: "furniture" the player may carry from one room to another (no tray refill). A natural strategy element: the mirror in the hall is needed more in the cellar.
- **15° turns** as elsewhere. Rooms are wide, so a slanted beam adds some geometry to each room, but the plan stays the main puzzle.

New mechanics considered, each a real engine change:

- **Latching gate** (not chosen): stays open once its cell has been lit, so the same beam can open a door and then be sent elsewhere. This brings real order into play, but the result now depends on the history of moves and not only on the board (Session, solver and tests would have to track it).
- **Fibre / relay** (chosen; already on the roadmap as portals/fibres): a receiver in one room sends the light it catches out again in another. That links rooms that are not neighbours, so the floor plan becomes a true graph.

## Forgetting and rediscovering pieces

Decided: a design rule, no code. A level's tray already limits what the player can choose, so "forgetting" only matters at the level of the galaxy: it is a design rule and a story, not a new restriction on the player.

Proposal: the galaxy starts with a **reduced palette**: mirror, splitter, filter, plus the level features. Pieces whose light can't be pictured (prism, grating, lens, black hole, hot plate, frosted glass, glow stones) are "forgotten". Later worlds **rediscover** one piece each in a strategic role, not as an angle puzzle:

- **Colour mirror**: sorts one beam into wings by colour.
- **Polarizer**: a dimmer that sets each wing's share exactly (cos² amounts).
- **Prism**: one beam becomes three coloured beams, each for its own wing. Used with exact amounts and strict rings, not as an angle puzzle.

Since this is a design rule, the existing rule *which pieces a world may use* (`LEVELS.md`) still allows every piece the parents know; the restriction lives in this document and in the trays.

## World plan (decided)

```
        Halls
       /     \
Locked Doors  Moving House
       \     /
   Wings of Colour
     /        \
Chain Reaction  House of Prisms
```

1. **Halls** (bridge, first world): mirrors and splitters, doorways, slits, fibres. Route and light budget.
2. **Locked Doors**: gates and photocells, and the rediscovered **polarizer**: a dimmer that pays a key exactly what it needs. Order, and light spent on keys.
3. **Moving House**: `free` furniture to carry between rooms. Allocation: which room gets the one piece that two rooms want.
4. **Wings of Colour** (merges 2 and 3): filters and the rediscovered **colour mirror**. A colour budget per wing.
5. **House of Prisms** (after 4): the rediscovered **prism**, one house whose rooms change their wishes.
6. **Chain Reaction** (after 4, beside 5): doors whose keys lie behind other doors. Pure planning, in steps of 45°.

Difficulty: each world opens at about 2–3 of 5 and ends at 4–5; the last levels of the galaxy are among the hardest in the game. Dimmer and a combining world were dropped from the sketch.

## Display

At 24×16 cells a phone in landscape (about 360 px of usable height) would show cells of about 20 px. Pieces need about 40 px to be dragged by touch, so the whole board can't simply be fitted. Options (A chosen first; after the playtest A and B were combined, see below):

- **A. Overview + room focus (chosen).** The level opens on the whole floor plan with the light drawn, rings and doorways marked, and what reaches each doorway shown (colour, amount). Tapping a room moves the camera into it (as the universe screen moves between galaxies). Pieces are placed in the room in view, at full cell size. Swiping, or arrows at the doorways, moves to the next room. This fits the theme, needs no fiddly gestures and keeps the current input code.
- **B. Free zoom and pan** (pinch, mouse wheel, two-finger pan, edges that scroll while dragging a piece). Flexible, but tray drags onto rooms off screen and the board turning in portrait make it fiddly.
- **C. Fit whole board, capped size** (about 18×12). No new UI, but rooms become small and few.

### What is built: seamless zoom (A and B together)

After the first playtest the room jumps were replaced by a free camera (feedback: zooming should be seamless). It works on every level, not only rooms levels:

- **Zoom** with a pinch, or the mouse wheel (or a touchpad pinch) on the empty board, around the fingers or the cursor. Over a piece the wheel still turns the piece. The closest view gives cells of 72 px; the furthest shows the whole board. A level whose whole board already gets cells of about that size doesn't zoom at all.
- **Pan** by dragging the empty board (one finger or the mouse), or with a sideways touchpad scroll. The view can't leave the board.
- **Edge scrolling:** a piece dragged near the edge of the view scrolls the view that way, faster the closer it is, so pieces can be carried anywhere.
- **Overview** button (top left, while zoomed in) or Escape glides back to the whole board.
- **Rooms:** a large rooms level (cells under 36 px for the whole board) opens on the floor plan; a tap on a room glides into it, framed with its walls, doorways and a strip of the rooms next door.
- A tap on a tray piece places it near the middle of the view.
- On short landscape screens (height under 500 px) a rooms level puts the tray in a column at the side, so the board gets nearly the full height.
- The board keeps its orientation while zoomed (a turned board on a tall screen stays turned).

**No amounts on the doorways.** A first version labelled each doorway with the light through it as a percentage. It was meant as a planning aid, but it gives away the amounts, which are one of the main sources of difficulty (LEVEL-DESIGN point 8): the player should work out that a doorway gets ½ or ¼, and the rings' meters show whether it was enough. The labels were removed; the room tool still reports the amounts per doorway for the designer.

Add **saving a level half done** (chosen): a large level takes longer than one sitting, and leaving it today loses the board.

Built: a rooms level (`isRoomsLevel`, see below) keeps its board when left, across reloads too (`src/game/boardSaves.ts`, local storage key `geolight.boards`, at most 30 boards). It keeps the pieces, the hints used and the play-time stats, so stars and the playtest log stay honest. Opening the level again puts the board back with a fresh undo history; a piece that no longer fits (the level changed since) goes back to the tray. A win, an empty board or resetting progress forgets it. Other levels are unchanged.

## Solvers and testing

Tried and measured on the prototype (22×14, par 5–6):

- **The exact solver doesn't reach.** It grows about 300× per tray piece and proves nothing beyond 2 pieces on this board in 2 minutes. Its hunt missed a 5-piece shortcut.
- **Splitting the search by rooms doesn't make it exact either.** Inside one open room of 7×7 there are already about as many layouts as on a whole small board, and the choices multiply from room to room. The room search below proves "no win with up to 3 pieces" in under a minute; each piece more costs about 50 times as much.
- **The effort model doesn't apply.** It scores light nobody can picture (points 1–2), which this galaxy avoids, and misses amounts and dependence, which it is built on. Its bar (80 tries) means nothing here.

So the testing for this galaxy is:

1. **The cheap checks** (`tests/rooms.test.ts`): every rooms level parses, is unsolved at the start and is won by its solution. Once levels join a world, the usual `npm test` checks cover them.
2. **`npm run level -- rooms <id | file.json> [--ms N] [--per-room K]`** (`src/level/rooms.ts`):
   - draws the **floor plan** (rooms by letter, doorways numbered; gaps of up to 3 cells in a wall line, gates and slits);
   - describes the reference solution's **plan**: how much light of which colour crosses which doorway, which way. Two solutions with the same plan differ only inside rooms;
   - **shortcuts**: a room-by-room search with a growing piece limit (1, 2, 3, … pieces), as long as time allows. "No win" is proof under its rules: at most 3 pieces per room, each room decided once, and no placed piece throwing light into a wall or off the board (light that a piece turns must end on a ring, a solar cell, a gate or another piece);
   - **other plans**: a beam search that adds one piece at a time and keeps the most promising boards, at most a few per plan so that different strategies survive. Every win it lists is real; it proves nothing.
3. **Playtests** are the real measure: the export (Settings → Playtest data) has each solve's active time and board changes, which ranked levels like ratings at 0.84.

What to aim for in a level: **one plan at par** (other layouts with the same plan are fine: they are geometry inside a room, not another strategy), no shortcut, and a tempting plan that fails (check it with `show --place`).

## Where it sits

The first world opens from **Spectrometer** (decided). Galaxy "Rooms" / "Räume", colour `#ff8fb1`, at (8.4, 5.4) on the universe map: chosen by me, to be confirmed **(decide)**.

## What makes a level a rooms level

`isRoomsLevel` (`src/level/rooms.ts`): a board of at least 140 cells with at least two rooms of 25 cells or more. Only such levels get the room tap and the board save (leave a level half done and find it as you left it). A test checks that every level of a galaxy marked `rooms: true` in `galaxies.json` is a rooms level and that no level elsewhere is.

## World 1: Halls

| # | Level | Idea | Points |
|---|---|---|---|
| 1 | Entrance Hall | Introduction: one laser shares ½, ¼ and ¼ across three rooms through two doors. Par 2. | 5, 8 |
| 2 | The East Wing | (prototype) Sharing ½ ¼ ⅛ ⅛ and paying a key first. Par 5. | 5, 6, 8, 10 |
| 3 | Through the Wall | (prototype "Relay") Fibre introduction: two beams must meet in the fibre's mouth. Par 4. | 3, 6, 8 |
| 4 | Guest Rooms | Two lasers, red and blue; each guest room needs its own colour, and the magenta ring in the middle needs both combined by a splitter. Par 4. | 3, 5, 8 |
| 5 | Night Shift | (prototype) Exact shares with nothing to spare and a detour round a sensor. Par 8. | 5, 6, 8, 10 |
| 6 | Grand Tour | Everything: key cell, gate, fibre, a red filter, five rooms. Par 5 (one mirror spare) plus turning the fibre exit. A deep `check` (25 min) found no win with up to 4 tray pieces, but that was a search, not a proof, and the layout count did not finish. | 3, 5, 8, 10 |
| ☾ | Two Windows | Shadow level: two light patches on a screen, one through a slit, one by fibre. | — |

`check` ratings: Entrance Hall trivial, Guest Rooms medium (32), Grand Tour very hard (306); for this galaxy those numbers mean little (see testing above), playtests decide the order.

The candidates that were weighed, all of them leaves of the tree today:

- **Spectrometer** (Beams, 17 ancestors; knows every piece except glow stones). The latest point of the laser galaxy.
- **Colour Box** (Echo, 13 ancestors).
- **Quasar** (Loop, 8 ancestors).
- Or several of them together, as an endgame galaxy that opens only once several galaxies are complete.

## World 2: Locked Doors (polarizer comes back)

A **polarizing door** is a fixed polarizer in a doorway: it passes only light that swings its way. Every reflection turns the light's axis α into −α, so the number of bounces on the way to a door matters, and a polarizer placed before or after a reflection makes the difference between all and nothing.

| # | Level | Idea | Points | `check` |
|---|---|---|---|---|
| 1 | The Polarized Door | Two polarizers let more light through a crossed door than one. | 5, 8 | trivial |
| 2 | Two Bounces | One bounce flips the light the wrong way; two slanted bounces don't. | 6, 11 | trivial |
| 3 | Key Behind Glass | The key sits behind a window; the polarizer must go after the splitter's reflection. | 6, 8, 10 | easy (19) |
| 4 | Opposite Windows | The window straight ahead is shut to reflected light; go round through the locked door instead. | 6, 10 | medium (27) |
| 5 | Enfilade | Three windows in a row: an extra polarizer in front of a window lets *more* light through (two 15° steps lose less than one 30° step). | 5, 8, 11 | trivial by the model; amounts |
| 6 | Double Lock | One polarizer at 30° before a splitter serves two windows at 60° and 120°, thanks to the flip. | 3, 8, 11 | medium (40) |
| 7 | Particular Guests | Rings that count only light of one swing (strict `pol`); narrow doors (slits) allow no slanted tricks; a key on the far side. | 6, 8, 10 | medium (53) |
| 8 | Master Key | Three keys, two gates, two windows, one polarizer. | 3, 8, 10 | hard (83) |
| ☾ | Shutters | A crossed shutter and a locked door. | — | easy |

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
| ☾ | Rearranged | Two windows from furniture. | — |

`check` does not model moving a `free` piece well (it counts few possible moves), so its effort numbers (5–17) are far too low here; the layout counts did not finish. Playtests decide.

## World 4: Wings of Colour (colour mirror comes back; merges 2 and 3)

| # | Level | Idea | Points | `check` |
|---|---|---|---|---|
| 1 | The Red Wing | A colour mirror sorts without losing anything. | — | trivial |
| 2 | Three Wings | The far white hall must be served first, by a long way round. | 5, 6, 8 | medium (49) |
| 3 | Repainting | Furniture: a colour mirror turned round merges red and blue for the magenta room. | 11, 12 | medium (37) |
| 4 | Colour Key | A window shuts out reflected blue, so blue goes round; green is the key. | 6, 8, 10 | medium (71) |
| 5 | Turning Colours | Mirror the whole beam first, then let the colour mirrors flip each colour into its window. | 6, 11 | easy (24) |
| 6 | Half of Everything | One splitter halves red and blue together (magenta) instead of two splitters. | 3, 8 | medium (32) |
| 7 | Making White | Three coloured lasers: split red and blue, merge them with turned-round colour mirrors into white and magenta. | 3, 8, 11 | very hard (236) |
| 8 | Open House | Everything: polarizing windows, a green key, furniture splitters, four colours. | 3, 8, 10, 12 | very hard (421) |
| ☾ | Stained Glass | A cyan and a red window. | — | — |

## World 5: House of Prisms (prism comes back)

`prismhouse`, deepening **Wings of Colour**. The prism comes back as the doc planned: one white beam becomes red, green and blue, each for its own room. A prism's fan is narrow (its three colours leave 10° to 25° apart), so it cannot aim colours at doors spread across a building; instead each fan lands in the rooms next to it, and the plan is about the white light *before* the prism: how much of it reaches the prism, which room gets the white that is left, and which colour pays a key. All six levels share one house of four rooms (entrance hall, north gallery, south-west room, south-east hall), whose tenants change their wishes from level to level ("the sequel that breaks").

| # | Level | Idea | Points | `check` |
|---|---|---|---|---|
| 1 | Rainbow Room | Introduction: one prism sends red into the gallery, green stays in the hall, blue goes down into the south-west room. Par 1. | 1, 2 | medium (74), 1 layout |
| 2 | Half for the Hall | The south-east hall wants white: split first, the prism only gets the other half (⅙ per colour). Par 3. | 6, 8, 10 | very hard (188) |
| 3 | The Gallery | The entrance hall wants white this time: the prism moves up into the gallery, and its blue goes down into the south-east hall. Par 2. | 5, 6 | hard (97), 1 plan (4 layouts) |
| 4 | Paid in Blue | The door to the south-east hall is a gate; the prism's blue pays its key in the south-west room while the white goes the long way round through the gallery. Par 4. | 8, 10 | very hard (441) |
| 5 | Two Rainbows | Five strict rings: one prism cannot reach them all, so the white is split and each half gets its own prism. Par 4. | 3, 8 | very hard (473) |
| 6 | The Rainbow Key | Two Rainbows behind the gate: the first rainbow's blue pays the key that lets the second rainbow's blue in. Par 4. | 8, 10 | very hard (436) |
| ☾ | Green on the Floor | Shadow level: one green spot on the floor of the next room; where the prism sits along the beam decides which tile. | — | medium |

`rooms`: no shortcut with up to 2 pieces in any level; for the par-4 levels a 5-minute search of 3 pieces (about 2.4 million boards each) found none either, which is evidence, not proof. As in the other Rooms worlds the effort numbers mean little here; the prism steps are rated as unforeseen moves, the splitters and mirrors as foreseen ones.

## World 6: Chain Reaction (doors that wait for doors)

`chainreaction`, deepening **Wings of Colour**. The user asked for a world that is really challenging and strategic, without trial and error. So nothing here has to be seen to be known: pieces turn in steps of 45° (`"rotationStep": 45`), every beam runs along a row or a column, and only mirrors, splitters, colour mirrors and one fibre are used. What is hard is the order: a door waits for a key, and the light for that key waits behind another door. All houses have six rooms (19×11); the tray holds exactly the pieces of the solution.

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
| ☾ | The Room Next Door | The door in the red window's own row is a decoy; one beam through the other door serves both windows. | — | 5 |

How they were made: the idea came first, then a search over positions for houses in which it is the only answer. That search used an exact solver written for boards of this kind (only straight rows and columns); it is not in the repository. It agreed with the game's tracer on 60 random boards (109 solutions). For each of the nine levels it searched every placement of the whole tray and found **exactly one solution**. Every reference solution was then checked with the real tracer, and none wins with a piece left out.

`check` confirms the parts it can reach: no win with up to 3 pieces except the par, and no other layout found, but from par 4 on its count does not finish. Its effort numbers are 1 to 18 tries (trivial to easy), so **none of these levels meets the bar of 80**. As in the other Rooms worlds that number says little: the model rates light nobody can picture, which is left out here on purpose, and does not see that a door is shut. A better hint at how tempting the wrong plans are: with doors and alarms taken away, Last Things First has 1584 winning layouts, Spare Colours 1142, Clockwork 1007; with them, one. Playtests decide whether the order is right.

## Prototype: The East Wing (now Halls 2)

Now `src/levels/halls/the-east-wing.json`; built only from existing features. (The prototype menu entries and the `#/prototype` route were removed once the prototypes joined Halls.)

**Idea in one sentence:** one laser feeds a six-room building. At the start its beam already fills the far ring in the north-east hall, but the light has to be shared out as ½, ¼, ⅛ and ⅛, and an eighth has to be spent on a key cell in the south-west before the locked door to the south-east opens. Points 5, 6, 8 and 10.

- 22×14 cells, six rooms of 7×7 with doorways, one gate. Tray: 3 splitters, 2 mirrors; par 5.
- Rings: north-east 0.45 (needs the half), south-east 0.2 behind the gate (needs a quarter), south-middle 0.1 and the key cell 0.1 (an eighth each).
- **The trap (point 6):** the south-middle ring sits right below the doorway of the middle hall, so one splitter there seems to serve both southern rooms. It does, but the south-east ring then gets ⅛ (63 %). The quarter has to go its own way, and the two eighths are split off in the south-west, next to the key.

What it showed:

- **Played: easy to medium (2–3), but fun.** More pieces per room in a later level.
- **The check doesn't scale.** From 3 tray pieces on, the search can only hunt: the layout count never finishes (2 minutes), and the effort (59, "medium") only measures turns at 15° steps. Its advice ("make the light harder to picture") points away from this galaxy's idea. This led to the `rooms` command.
- **A shortcut the check missed.** The first version had par 6; the plan hunt found 5-piece wins, in which one mirror at 60° sends the key cell's eighth on a slant and saves a second mirror. They had the same plan as the reference, so the fix was to take the 5-piece layout as the solution (par 5, one mirror fewer in the tray). `rooms` now finds no win with up to 3 pieces and one plan at par.
- **The display doesn't scale.** On a phone in landscape the board gets cells of about 13 CSS px; pieces need about 40. Fitting the whole board works on a desktop only.

## Prototype: Night Shift (now Halls 5)

`src/levels/halls/night-shift.json`, more pieces per room (par 8: 3 splitters, 4 mirrors, a red filter).

**Idea in one sentence:** one white laser has to pay four rooms exactly (½, ¼, ⅛, ⅛) with nothing to spare. The straight beam already reaches the red ring and spoils it. A sensor in the middle hall makes the short way to the north-east hall illegal, so the eighth for the south-east room has to come up from the south and wind round the sensor. Points 5, 6, 8 and 10.

- The red ring (strict) needs half the white light through a red filter (⅙ of red); a quarter through the filter is too little.
- The south-east room lies behind a gate whose key cell is in the south-middle room, and its only way in is through the north-east hall. So two beams have to reach the north-east hall, one of them round the sensor (three mirrors in the middle hall).
- **Doors are slits.** With open doorways, the plan hunt found 6-piece wins in which slanted beams (15° steps) threaded through doors and past the sensor in ways no plan foresaw. A slit only lets through a beam that meets its gap, which from a piece in a cell's centre means a straight or a 45° beam, so light crosses from room to room in plannable lines while it can still run on a slant inside a room. No piece can stand in a slit.
- `rooms`: no win with up to 2 pieces (3 did not finish in 80 s), and the plan hunt found no other plan. The hunt is weak exactly where this galaxy is strong: a detour of several mirrors looks like no progress until its last mirror, so a greedy search drops it. It lost even the reference. Playtests decide.

## Fibres (built)

Chosen behaviour (my suggestion, open to change after playtests): a fibre is a pair of fixed ends that the level places; an end may be turnable (`lock: rotate`) so the player aims what comes out. It loses nothing. Light that goes into an end's mouth (from the side it faces) leaves the other end along the way that end faces, and light from behind is lost. Fibres work both ways.

The strategic point is that a fibre **adds up** what goes into its mouth: beams that went separate ways come out as one. That makes amounts the planning problem (points 3 and 8): what share of the light to send into the fibre, and by which routes.

Engine: `fibre` type in `src/core/entities/index.ts` (round body, so a beam meets it the same way at every angle); surfaces can look up other entities by id (`find`), which the fibre uses to find its partner. Validation requires named pairs. The cable between the two ends is drawn faintly under the board.

Tools: the floor plan lists a fibre as a doorway (`F`) between the rooms of its ends, and plans show the light through it. The plan hunt now also turns the level's own turnable pieces (once each, at no cost in pieces); before, it could not find a plan that needs a pre-placed piece turned.

## Prototype: Relay (now Halls 3, Through the Wall)

`src/levels/halls/through-the-wall.json` (renamed: the id `relay` was taken by a Lens level), 22×14, five rooms. The east hall (C) has no door: the only way in is a fibre from the middle room below (E), whose exit end the player turns.

Idea: the east hall needs ¾ of the laser (two rings at 0.35, so 3/8 each), the south-west room needs ¼ (0.2). No single route carries ¾, so two beams, ½ down from the north room and ¼ from the west, must meet in the fibre's mouth (points 3 and 8). Sending a plain half into the fibre is the tempting route that fails (point 6).

Par 4 (3 splitters, 1 mirror; 1 mirror spare) plus turning the exit end. `check`: no win with 0–2 tray pieces (exact); 3 not finished. `rooms`: no shortcut with up to 2 pieces; the plan hunt finds only the reference plan (3 layouts, the east splitter at slightly different places and angles). Expected to be easier than Night Shift: it is the fibre's introduction.
