# Eclipse: a galaxy with a day and a night

Its worlds are **Moonstones**, **Colours of the Night**, **Moonlight** and **Tides** (`src/levels/moonstones/`, `src/levels/nightcolours/`, `src/levels/moonlight/`, `src/levels/tides/`), six levels (Moonlight: seven, Tides: thirteen) and a shadow level each. The galaxy opens from *Colours*.

## The rule

Every board has a day and a night, and one layout has to solve both.

- Lasers shine by day only. By night they are dark, but still in the way.
- **Moonstones** are fixed parts of the board. By day a stone catches all light that falls on it, from any side, and adds it up. By night it sends that light out as one beam, the way its tip points, with the colours and the strength it caught. It is all the light the night has.
- The player's pieces stay where they are, so the night's beam meets them from another side.
- A ring or sensor can belong to one half; without a phase it must be right in both.
- The half that is not in view shows its light as dashed lines; this is on from the start, and a button hides it.

The galaxy brings only this rule of the board. Pieces come from the worlds, as everywhere. The stones are fixed: with a stone the player can aim, the direct line to a ring is nearly always the best answer.

What each galaxy asks: Beams, where does the light go? Echo and Loop, what does the border do to it? Rooms, how do I plan a route? **Eclipse: what do I save, and what will these pieces do to it later?**

## Ideas the levels are built on

1. **Light runs backwards.** A beam sent back along the way it came returns to the laser. At every splitter half of it leaves on the fourth side, where no day light ever goes.
2. **The way in is not the way out.** The shortest way into a stone often stands in front of its tip, or turns the night's beam into the laser.
3. **What is spent is missing.** Rings that shine brightly by day leave the night dark.
4. **A stone adds up.** It is the only thing in the game that makes one beam out of two.
5. **A colour mirror is only there for its own colour.** By night it can be a mirror, a window, or the place where two colours join.

6. **A moonstone forgets the polarization.** The laser is polarized, the night's light is not, so a polarizing cube is a window or a mirror by day and a splitter by night.
7. **A door has opening hours.** A solar cell keeps nothing: each half has to pay for its own doors. The same door can be a way out by day and a way in by night, and a shut door is a wall that costs no piece.

Pieces turn in steps of 45° (`"rotationStep": 45`). Every beam can be pictured, there are hardly any odd shortcuts, and the exact search reaches one piece further than with 15° steps.

## The levels

"Exact": all layouts are counted. "Hunt": the search does not finish, so there may be more. No search finds a win with fewer pieces than par; up to 3 pieces that is proof, above that it is a hunt.

### Moonstones (mirrors and splitters)

| # | Level | Twist | Trap | Par | Layouts |
| --- | --- | --- | --- | --- | --- |
| 1 | First Moon | The day has to share. | All the light to the stone: a bright night and a dark day ring. | 2 | 1 (exact) |
| 2 | The Way Back | The night runs back through both splitters and leaves each on its fourth side. | The second splitter fits in any column by day; by night only one column hits the ring. | 3 | 1 (exact) |
| 3 | Round Trip | A loop, run one way by day and the other way by night. The splitter then feeds a ring that stands in the laser's own road, where it is no hindrance by day. | One splitter on the stone's row solves the day and one night ring; the other stays dark. | 3 | 8, one loop in several columns (exact) |
| 4 | Slip Road | A mirror turned flat sends the light that passes the splitter back into it, and from there onto the road. | The chain of splitters works at once by day. The night's beam goes through and off the board. | 4 | 2, mirror images (exact) |
| 5 | The Back Door | The stone has to be fed from behind, and its beam joins the chain of splitters from below. | The short way in puts a mirror in front of the stone's tip: the day is perfect, the night dark. | 6 | one idea (hunt) |
| 6 | Saved Up | A half and a quarter meet in the stone from above and below; its beam is split once more on the way out. | A chain in the wrong column: the night's half beam crosses a splitter of the day, and one ring gets half of what it needs. | 6 | one idea (hunt) |

### Colours of the Night (brings back the colour mirror)

| # | Level | Twist | Trap | Par | Layouts |
| --- | --- | --- | --- | --- | --- |
| 1 | Blue for Later | Blue has to come into the stone from the side. | Straight up into the stone: one piece solves the day, and the night runs back into the laser. | 2 | 1 (exact) |
| 2 | Red by Day | The colour mirror is a mirror for red and a window for cyan. | Mirror and colour mirror swapped, or the stone fed along its own way out: the day looks the same, the night is blocked. | 5 | one idea (hunt) |
| 3 | Put Together | The mirrors that took three colours apart by day join them again by night. | One stone is left empty, and the ring lacks a colour. | 4 | 2 (hunt) |
| 4 | The Same Road | The fork the day uses is also the night's way in, from its other side. | Blue straight down into the stone: two pieces solve the day and send the night into the laser. | 4 | 1 (exact) |
| 5 | Trading Colours | Coming from the other side, each colour takes the other's way, and the stone has to be fed from behind. | The night joins the road one colour mirror too late. | 6 | one idea (hunt) |
| 6 | Above and Below | Three colours are sorted upwards by day and downwards by night, by the same three mirrors. | The night's share is taken after the first colour mirror: it lacks red, and the mirror that brings it to the stone's tip stops the night's beam. | 6 | one idea (hunt) |

### Moonlight (brings in the polarizing cube)

`moonlight`, after *Colours of the Night*. One cube, two jobs: the laser swings at 0° (the cube is a clear window) or at 90° (it is a plain mirror), and by night the same cube splits the stone's light in two (points 3, 5, 6 and 11). The levels are built so that day and night compete: light spent in one half is missing in the other, and a piece put down for the day also stands there at night.

| # | Level | Twist | Trap | Par | Layouts |
| --- | --- | --- | --- | --- | --- |
| 1 | Clear by Day | The cube stands in the laser's road, where it isn't there by day and splits by night. One splitter works only at night. | Cube and splitter swapped: all three night rings are full and the day ring is dark. | 3 | 1 (exact) |
| 2 | Behind the Mirror | One corner, two jobs: by day the cube is a mirror there, and by night half of the light goes on to a ring behind that mirror. | A mirror in the corner and the cube elsewhere: the day is done and so is one night ring, the ring behind the mirror stays dark. | 3 | 1 (exact) |
| 3 | Every Last Bit | The night ring is full before the first move and the day's pieces take that light away. It wants three eighths, so two paths have to meet in it again. | A splitter for the day ring: the night ring stops at 72 %. | 4 | 1 (exact) |
| 4 | Night Porter | One door, two shifts: by day it must stay shut in front of the alarm, by night the stone's light has to pay for it and go through. | Cube and splitter swapped: the night is perfect, the day ring has only half (54 %). | 3 | 1 (exact) |
| 5 | This Way Round | By day the cube is a window in the stone's row, by night it sends half of the light down to a splitter in an empty corner. | Cube and splitter swapped: the day is done, the night ring stops at 54 %. | 4 | 1 (exact) |
| 6 | That Way Round | The same board and the same pieces with the laser's swing turned: what was a window is now a mirror, and every piece needs a new job. | The solution of *This Way Round*: the day is still done, the night ring is black. | 4 | 1 (exact) |
| 7 | Round the Clock | Light passes all five pieces by day and by night, so no piece can be moved for one half alone. | The same picture one cell higher, past the cube's row: everything is full but the night ring (86 %). | 5 | 1 (exact) |

"Exact" comes from a search for straight-line boards that is not in the repository. For That Way Round and Round the Clock `check` runs out of time before it has counted the layouts.

Shadow levels: *Night Picture* and *True Colours* show the same picture day and night (screens without a phase). *The Same Window* (Moonlight) has a screen for each half in the same place, each with its own picture. *Ebb and Flow* (Tides) does the same behind a door: one light by day, two by night.

The effort model rates all of them trivial or easy (0 to 32 tries), so none meets the bar of 120. It judges both halves at once, while a player sees one at a time and has to remember the other, so its number says little here. The ratings of the eight prototypes (1 to 3) are too few to teach it that. Players' times and ratings count (Settings → Playtest data).

### Tides (no new piece: doors and solar cells)

`tides`, after *Moonstones*. Mirrors, splitters and a red pane are all the player gets; what is new is that a door may be open in one half and shut in the other. Each level uses the doors for something else.

| # | Level | Twist | Trap | Par | Layouts |
| --- | --- | --- | --- | --- | --- |
| 1 | Opening Hours | The door is paid for by day, so that the stone is filled from below and its road is clear at night. | Round the door along the top row: the stone is full, but the splitter that fed it stands in its beam (54 %). | 2 | 2 (exact) |
| 2 | One Toll for Two | One splitter pays the solar cell in both halves, hit from a different side each time. | Mirror and splitter finish the day at once; nothing is saved and the night is black. | 3 | 1 (exact) |
| 3 | Closing Time | The door is open by day to feed the stone, and at night the shut door shields the sensor from the stone's other half. | Down a column beside the door: the day is done and the alarm quiet, the night ring stops at 52 %. | 3 | 1 (exact) |
| 4 | Bolted Down | The red pane stands in the way of the door's light. Turned edge-on it is not there by day, and at night it meets the stone's beam square on. | The pane left as it is: the night is perfect, but a third of the light does not open the door. With the pane turned but both splitters in one column, the night ring stops at 56 %. | 3 + a turn | 1 (exact) |
| 5 | In and Out | Light goes out through the door by day and comes back in through it at night. | The same three splitters round the door: the day is done, the night ring stops at 52 %. | 3 | 1 (exact) |
| 6 | The Doorkeeper | One stone holds the door open for the other, and what is left of its light tops up the ring. | The second splitter higher up: everything works but the ring stops at 86 %. | 3 | 1 (exact) |
| 7 | Nobody Asked for Red | The pane is a dimmer: a third of the day's light still opens the door, a third of the night's does not. | Without it all rings are full, but the door is open at night too and the alarm goes off. | 4 | 1 (exact) |
| 8 | There and Back | Two doors in a row, paid for and passed in both halves, in opposite directions. | Round the doors through a free column: the day is done, the night ring stops at 52 %. | 4 | 1 (exact) |
| 9 | Spring Tide | The weaker stone pays both doors for the stronger one, and a splitter has to do a mirror's job. | The mirror where a mirror belongs: the night is perfect, the day ring stops at 54 %. | 5 | 1 (exact) |
| 10 | Red Sky at Night | A splitter turned flat in front of the door throws half of the light back into the solar cell, so the door pays for itself and the stone keeps its full half. | The door's share taken from the stone's light: the day is done, the night ring stops at 54 %. | 4 | 1 (exact) |
| 11 | Against the Current | A mirror turned flat sends the light back up the row, and only what swims back reaches the solar cell. | One splitter turned the other way: the day is done, both night rings stop at 90 %. | 5 | 1 (exact) |
| 12 | Canal Lock | One door is open only by day, the other only at night, and the light goes round in the chamber between them until each gets its share. | The day solved some other way: the night ring stops at 83 %. | 5 | 1 (exact) |
| 13 | Weigh Anchor | The weak stone pays the door for the strong one. Three splitters in a column serve both halves. | Round the day's door through a free column: the day is done, both night rings stop at 54 %. | 6 | 1 (exact, own search) |

The first nine layouts come from `check`, which counts them all, and so does it for Red Sky at Night and Canal Lock. For Against the Current and Weigh Anchor it runs out of time; there the single layout was counted with a search for straight-line boards that is not in the repository. Levels 10 to 13 are the ring of the anchor, the hard end of the world. An earlier Canal Lock was dropped because its day had only one answer, which solved the night too: check that the day can be solved in ways that leave the night dark.

## Designing more levels

- **The day must charge the night.** Halves with a laser each are two small puzzles on one board: the first solution mostly solves both. One laser for both halves with pieces that are only there by night feels like having several lasers.
- **Let day pieces stand in the night's way**, and use 4 to 6 pieces after the first levels.
- **Idea first.** Think of the idea, look at its light with `show --place`, then use the tools to find shortcuts.
- **Leave a level out** if the natural answer to the day is most of the solution.

## Ideas for more worlds

- **Totality**: larger boards with several stones and rings that never sleep.
