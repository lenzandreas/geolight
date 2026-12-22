# Eclipse: a galaxy with a day and a night

Two worlds are built: **Moonstones** and **Colours of the Night** (`src/levels/moonstones/`, `src/levels/nightcolours/`), six levels and a shadow level each. The galaxy opens from *Colours*. Open decisions are marked **(decide)**.

## The rule

Every board has a day and a night, and one layout has to solve both.

- Lasers shine by day only. By night they are dark, but still in the way.
- **Moonstones** are fixed parts of the board. By day a stone catches all light that falls on it, from any side, and adds it up. By night it sends that light out as one beam, the way its tip points, with the colours and the strength it caught. It is all the light the night has.
- The player's pieces stay where they are, so the night's beam meets them from another side.
- A ring or sensor can belong to one half; without a phase it must be right in both.

The galaxy brings only this rule of the board. Pieces come from the worlds, as everywhere (the user's decision; for the same reason the stones are fixed and not in the tray).

What each galaxy asks: Beams, where does the light go? Echo and Loop, what does the border do to it? Rooms, how do I plan a route? **Eclipse: what do I save, and what will these pieces do to it later?**

## Ideas the levels are built on

1. **Light runs backwards.** A beam sent back along the way it came returns to the laser. At every splitter half of it leaves on the fourth side, where no day light ever goes.
2. **The way in is not the way out.** The shortest way into a stone often stands in front of its tip, or turns the night's beam into the laser.
3. **What is spent is missing.** Rings that shine brightly by day leave the night dark.
4. **A stone adds up.** It is the only thing in the game that makes one beam out of two.
5. **A colour mirror is only there for its own colour.** By night it can be a mirror, a window, or the place where two colours join.

Pieces turn in steps of 45° (`"rotationStep": 45`). Every beam can be pictured, nearly all odd shortcuts are gone, and the exact search reaches one piece further.

## The levels

"Exact": all layouts were counted. "Hunt": the search was not finished, so there may be more. No search found a win with fewer pieces than par; up to 3 pieces that is proved, above that it was hunted.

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

Shadow levels: *Night Picture* and *True Colours* show the same picture day and night (screens without a phase).

The effort model rates all of them trivial or easy (0 to 19 tries). It builds one solution move by move and does not see that a move that is right by day can be wrong by night, so its number says little here. Players' times and ratings count (Settings → Playtest data).

## How we got here

1. Boards whose halves each had their own laser (Good Night, Changing Shifts, Night Vision; then Trading Places, Graveyard Shift, Round the Clock): solved in under a minute, "super easy", and the first solution mostly solved both halves. They were two small puzzles on one board, and no search over such boards could mend that.
2. One shared laser and a mirror that is only there by night (Points, Both Ways Round, Half Way Round, Short Cut): "better", but "the day night basically just means having multiple lasers".
3. The day charges the night (chosen from three options; the others were pieces that turn at dusk, and a moon that blocks a different spot each hour). First with stones in the tray: with a stone the player aims, the direct line to a ring is nearly always the best answer. Fixed stones took that away.

4. Before the first playtest of the fixed stones the user asked for more difficulty: most levels went from 2–4 to 4–6 pieces, with day pieces that stand in the night's way.

Lessons for more levels: think of the idea first and draw the light by hand, then use the tools to find shortcuts. If the natural day answer is most of the solution, leave the level out.

## Later worlds (proposal)

- **Tides**: gates and solar cells. A door that is open only by day; light spent on a key in one half only.
- **Moonlight**: the polarizer, nearly clear for one half and dark for the other.
- **Totality**: larger boards with several stones and rings that never sleep.

**(decide)** after the playtest: is the other half's dotted light right to be on from the start?
