# Eclipse: a galaxy with a day and a night

Its worlds are **Moonstones**, **Colours of the Night** and **Moonlight** (`src/levels/moonstones/`, `src/levels/nightcolours/`, `src/levels/moonlight/`), six levels and a shadow level each. The galaxy opens from *Colours*.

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

`moonlight`, after *Colours of the Night*. One cube, two jobs: the laser swings at 0° (the cube is a clear window) or at 90° (it is a plain mirror), and by night the same cube splits the stone's light in two (points 3, 5, 6 and 11).

| # | Level | Twist | Trap | Par | Layouts |
| --- | --- | --- | --- | --- | --- |
| 1 | Clear by Day | The cube stands in the laser's road, where it isn't there by day and splits by night. | Cube and splitter swapped: both night rings are full and the day ring is dark. | 2 | 1 (exact) |
| 2 | Mirror by Day | By day cube and mirror can be swapped, by night they can't. | Swapped: the day is perfect, one night ring stays dark and the other gets twice its share. | 3 | 1 (exact) |
| 3 | Sorted Once | A second cube never divides what the first has sorted; it is a plain mirror for it. | The second cube in the splitter's other arm divides that ring's light: 56 %. | 3 | 1 (exact) |
| 4 | Open and Shut | One cube is a window for one laser and a mirror for the other, at the same time. | Mirror and cube swapped: both day rings are full and the night is black. | 3 | 1 (exact) |
| 5 | No Blue Tonight | Blue has to be sent off before the stone, although by day nothing asks for it there. | Blue taken from the laser's own beam: every ring but the white day ring is full (74 %). | 4 | 2 (hunt) |
| 6 | Fair Shares | The day is solved before the first move. Splitter and cubes share the stone's light into four eighths and stay out of the day's way. | Both cubes in a row, as in Sorted Once: the second one doesn't share, and one ring gets a double portion while two stay dark. | 5 | 2 (exact, see below) |

"Exact" for Fair Shares comes from a search for straight-line boards that is not in the repository; `check` stops counting at 2.

Shadow levels: *Night Picture* and *True Colours* show the same picture day and night (screens without a phase). *The Same Window* (Moonlight) has a screen for each half in the same place, each with its own picture.

The effort model rates all of them trivial or easy (0 to 19 tries), so none meets the bar of 80. It builds one solution move by move and does not see that a move that is right by day can be wrong by night, so its number says little here. Players' times and ratings count (Settings → Playtest data).

## Designing more levels

- **The day must charge the night.** Halves with a laser each are two small puzzles on one board: the first solution mostly solves both. One laser for both halves with pieces that are only there by night feels like having several lasers.
- **Let day pieces stand in the night's way**, and use 4 to 6 pieces after the first levels.
- **Idea first.** Think of the idea, look at its light with `show --place`, then use the tools to find shortcuts.
- **Leave a level out** if the natural answer to the day is most of the solution.

## Ideas for more worlds

- **Tides**: gates and solar cells. A door that is open only by day; light spent on a key in one half only.
- **Totality**: larger boards with several stones and rings that never sleep.
