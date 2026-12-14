# Rooms: a galaxy of large, planned levels (proposal)

Draft. Nothing in the game is built yet; a first prototype level is in `prototypes/rooms/`. Decisions still open are marked **(decide)**.

## Decisions so far

- **Display**: overview + room focus (option A below).
- **Parent**: Spectrometer, the last world of Beams.
- **Forgetting**: a design rule only. No engine or notebook change; the galaxy's trays keep to pieces whose light can be pictured, and later worlds bring others back as their theme.
- **Angles**: 15° steps as everywhere else.
- **New mechanics**: fibres / relays, and saving a level half done. No latching gates.
- **Testing**: the room-aware check (below), plus playtest times.
- **Next step**: a prototype level built only from existing features, to try the idea before any engine work.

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

## World sketch (6+ levels each, easy to hard)

1. **Halls** (bridge, first world): mirrors and splitters, doorways, 45° turns. Route and piece budget.
2. **Locked Doors**: gates and photocells. Order, and light spent on keys.
3. **Moving House**: `free` furniture to carry between rooms. Allocation.
4. **Wings of Colour**: filters and, rediscovered, colour mirrors. A colour budget per wing.
5. **Dimmer**: rediscovered polarizer. Exact shares.
6. A combining world (e.g. 2 + 4) for the endgame.

## Display

At 24×16 cells a phone in landscape (about 360 px of usable height) would show cells of about 20 px. Pieces need about 40 px to be dragged by touch, so the whole board can't simply be fitted. Options (A chosen):

- **A. Overview + room focus (chosen).** The level opens on the whole floor plan with the light drawn, rings and doorways marked, and what reaches each doorway shown (colour, amount). Tapping a room moves the camera into it (as the universe screen moves between galaxies). Pieces are placed in the room in view, at full cell size. Swiping, or arrows at the doorways, moves to the next room. This fits the theme, needs no fiddly gestures and keeps the current input code.
- **B. Free zoom and pan** (pinch, mouse wheel, two-finger pan, edges that scroll while dragging a piece). Flexible, but tray drags onto rooms off screen and the board turning in portrait make it fiddly.
- **C. Fit whole board, capped size** (about 18×12). No new UI, but rooms become small and few.

Add **saving a level half done** (chosen): a large level takes longer than one sitting, and leaving it today loses the board.

## Solvers and testing

The existing tools don't fit:

- The exact solver grows about 300× per tray piece; these levels have par 6–10.
- The effort model scores points 1–2 and misses amounts and dependence, which is exactly where the difficulty of this galaxy lies. Its bar (80 tries) means nothing here.

Proposal:

1. **Keep the cheap checks in `npm test`**: unsolved at the start, the solution wins with 3 stars, no win with one piece. All of these stay fast on big boards.
2. **A room-aware check** (`npm run level -- rooms <id>`), a new tool:
   - finds the rooms (areas closed by walls and gates) and their ports (doorways, slits);
   - for each room, lists exhaustively which beams leaving through its ports it can make from the beams entering it, with 0, 1 or 2 pieces (cheap: one small room, few pieces);
   - searches over the floor plan for combinations that win within the tray: the number of **plans** at par, and shortcuts with fewer pieces.

   This is exact as long as light passes between rooms only through ports (walls absorb), and it turns a search over 8 pieces into several searches over 2 pieces plus a small search over the graph.
3. **A plan-based difficulty measure** instead of effort: how many plans look possible at the start, and how many of them fail only late (a wing found to be short of light or pieces after several rooms are done). Few winning plans and many that fail late make a level hard.
4. **Playtests as the real measure**: the existing export (active time, board changes) works unchanged. Time ranked levels like ratings at 0.84, better than any model.
5. **Hints by plan, not by piece**: the first hint names the route ("the east wing gets its light through the cellar"), later hints solve one room each.

## Where it sits

The first world opens from **Spectrometer** (decided). Still open **(decide)**: the name (working name "Halls" / "Hallen"), the colour and the place on the universe map.

The candidates that were weighed, all of them leaves of the tree today:

- **Spectrometer** (Beams, 17 ancestors; knows every piece except glow stones). The latest point of the laser galaxy.
- **Colour Box** (Echo, 13 ancestors).
- **Quasar** (Loop, 8 ancestors).
- Or several of them together, as an endgame galaxy that opens only once several galaxies are complete.

## Prototype: The East Wing

`prototypes/rooms/the-east-wing.json` is built only from existing features. The main menu lists it as "Prototype: The East Wing" (address `#/prototype/the-east-wing`; in dev builds add `?solve` for the solution). Every file in `prototypes/<galaxy>/` gets such a menu entry. Prototypes belong to no world and count for nothing in the campaign, and `npm test` does not check them; a solve is logged in the playtest data like any other level.

**Idea in one sentence:** one laser feeds a six-room building. At the start its beam already fills the far ring in the north-east hall, but the light has to be shared out as ½, ¼, ⅛ and ⅛, and an eighth has to be spent on a key cell in the south-west before the locked door to the south-east opens. Points 5, 6, 8 and 10.

- 22×14 cells, six rooms of 7×7 with doorways, one gate. Tray: 3 splitters, 3 mirrors; par 6.
- Rings: north-east 0.45 (needs the half), south-east 0.2 behind the gate (needs a quarter), south-middle 0.1 and the key cell 0.1 (an eighth each).
- **The trap (point 6):** the south-middle ring sits right below the doorway of the middle hall, so one splitter there seems to serve both southern rooms. It does, but the south-east ring then gets ⅛ (63 %). The quarter has to go its own way, and the two eighths are split off in the south-west, next to the key.

What it showed:

- **The check doesn't scale.** From 3 tray pieces on, the search can only hunt: the layout count never finishes (2 minutes), and the effort (59, "medium") only measures turns at 15° steps. Its advice ("make the light harder to picture") points away from this galaxy's idea. This is the case for the room-aware check.
- **The display doesn't scale.** On a phone in landscape the board gets cells of about 13 CSS px; pieces need about 40. Fitting the whole board works on a desktop only.
- **Next for the level itself:** the inside of each room is still nearly empty, so several placements per room probably work. Exact amounts should narrow it once the room-aware check can count layouts.
