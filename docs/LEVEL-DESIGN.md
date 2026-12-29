# Designing hard levels

For authors who can't see the game: the tools trace the light, you choose and react. File format: [LEVELS.md](LEVELS.md). What each galaxy asks for: [GALAXIES.md](GALAXIES.md). Existing ideas: `grep '<level id>' docs/TWISTS.md`.

## Commands

```bash
npm run level -- list                      # worlds and their levels
npm run level -- pieces <world>            # pieces its levels may and must use
npm run level -- show <id or file.json> [--solve] [--place type@x,y@angle] [--turn id@angle] [--move id@x,y]
npm run level -- check <id or file.json> [--deep]
npm run level -- rooms <id or file.json> [--ms N]   # rooms levels, see GALAXIES.md
npm run report                             # solver over all levels (REPORT_LEVELS=a,b)
```

- `show` prints the board with its light, what every ring and sensor gets, and every beam with its direction, colour, power and end. `--place` (repeatable, empty cells only) changes only the picture. With parameters: `"filter:color=red@5,4@0"`.
- `check` takes up to a minute, `--deep` a few. It ends with `VERDICT: PASS` or `FAIL`, problems, fixes and the `BAR:` line.

**Never work out by hand where light goes.** Useful to know:

- A mirror or splitter at 45° sends a beam running right up, left down, up right, down left; at 135° right down, left up, up left, down right.
- A slanted beam can cross a ring's cell and miss the ring: trust the Targets table.
- Red and green leave a prism close together: put strict rings several cells away.
- A polarizer keeps cos² of the angle: 15° 0.93, 30° 0.75, 45° 0.5, 60° 0.25, 90° 0. Every reflection turns the axis α into −α.

## What makes a level hard

A level is hard when a player takes long to find the solution, not when it has many pieces or walls. From most to least effective, judged by players' ratings; `check` measures the ones marked *(m)*:

1. **Light the player can't picture** *(m)*. Gratings, prisms, lenses in a laser beam and black holes send light off at angles nobody can work out. Put one at a step the solution can't do without. Turns by steps of 15° (mirrors, splitters, hot plates) are pictured in advance, slanted or not.
2. **Colours that change** *(m)*. A prism or grating sends each colour its own way. Colour mirrors and filters alone are reasoned out and rated easy; `check` overrates colour mirrors.
3. **One piece, two beams** *(m)*. Two beams meet on one piece that does a job for each; par lower than the number of jobs forces it. Weak alone (`check` overrates it), strong with light that can't be pictured.
4. **An open board** *(m)*. Every lit cell is a place to consider. Walls and corridors outline the path and make a level easy.
5. **A step that looks like a step back** *(m)*. The right move sends light away from the rings. Players try it last.
6. **A tempting route that fails** *(m)*. It trips a sensor, brings too little light or a wrong colour, or needs a piece too many.
7. **Few solutions** *(m)*. One to three layouts at par.
8. **Exact amounts.** `required` just below what the right split delivers (½, ¼, ⅑, cos²), `strict`, `each` and `pol` rings. Amounts that have to be worked out are hard, and `check` underrates them.
9. **Throwing light away.** A piece whose only job is to remove light.
10. **Order and dependence.** A gate whose key takes a share of the light first.
11. **An unusual use of a piece.** A single colour through a prism as an odd-angle mirror; glass shifts that must add up to a slit's offset.
12. **Pre-placed pieces and decoys** (weak). A piece that must be turned *out* of the beam is worth more than one at a wrong angle.

Use two to four of them, at least one of the first three.

Patterns that work:

- **The sequel that breaks:** the board of the level before with one change in the amounts, so the remembered answer fails.
- **Odd angles twice:** a prism or grating feeding a black hole, or a lens after a grating.
- **Crossing beams:** a grid of beams with their rings at the far ends, and a piece on a crossing (pane, mirror, colour mirror) that changes both. With one piece fewer than there are wrong rings it is hard and can still be reasoned out.
- **One grating, many angles:** par 1 on an open board has a high effort, but it is a sweep: give it an idea of its own.
- **The rainbow in plain view:** bolt the grating or prism down, so its light is there from the start, and put one piece where two colours, or two rainbows, need it. Odd angles then stay readable.
- **Glass sums on an open board:** two or three panes whose shifts add up.

Also know:

- Glow (sunlight, glow stones, frosted glass) is easy to picture. In a Glow world, take the difficulty from amounts, order, strict colours, or a laser step before the light becomes a glow.
- Rings with `"radius": 0.1` close extra solutions at odd angles, but not for beams on the grid.
- Mirror-only boards stay medium at most.
- An intro that names the spot gives the level away.

## Fun and surprise

Hard is not fun. A level is fun when its search ends in an *aha*: a piece turns out to be *for* something else. Before building, write down **the twist** (what the player will realise) and **the trap** (what they try first, and how it visibly fails). If you can't name the twist, the level isn't finished, whatever its effort.

1. **A piece does a job nobody expected of it:** a prism as a splitter, a filter on a crossing that colours two beams.
2. **The first idea fails in plain sight, by a little:** a ring at 94 %, one stray colour in a strict ring. A trap where nothing lights teaches nothing.
3. **Fair:** everything the solution relies on is visible or known from earlier levels. Nothing hinges on a difference the player can't see.
4. **A clean solution:** few pieces doing a lot.
5. **A twist on something familiar:** an early piece in a new role, a pre-placed piece that has to give up a good job.

It spoils the fun when sweeping cells and angles beats thinking, when a right and a wrong placement look the same, when decoys are merely useless, and when walls do the thinking.

## Procedure

1. **Idea.** Pick a world (`list`, `pieces`), look at two of its later levels with `show --solve`. Write down the idea in one sentence (which of the 12 points), the twist and the trap. Pick a new id.
2. **Bare board.** The file with grid (9×7 to 12×9 works well), source, empty `inventory` and `solution`.
3. **Solved board.** Add 2 to 4 pieces one at a time with `show --place`. Every piece should turn, split or change the light.
4. **Rings.** Put a ring where each goal beam ends or passes, with `required` at about 90 % of its power; for one colour add `color` and `"strict": true`. Copy the pieces into `solution` and `inventory`. `show --solve` must say `SOLVED`.
5. **Difficulty.** Apply the idea, one change at a time, `show --solve` after each:
   - tempting route: a `sensor` on a cell only the wrong light crosses;
   - step back: the first piece sends the light away from the rings;
   - two jobs: move a ring or source so that two beams cross in one cell;
   - exact amounts: `required` just under what the solution delivers;
   - misleading pre-placed piece: move a solution piece to `entities` with an `id`, `"lock": "rotate"` and a wrong angle;
   - decoys: extra tray pieces, with `par` set.

   Write the `intro` (en, de): a hint at the idea, not at the spot.
6. **Check** and work through its list from the top; after every change `show --solve`, then `check`.
7. **Register** the id in `worlds.json` (hard levels near the end), redraw the world's constellation, add a line to `docs/TWISTS.md`, run `npm test`.

| The check says | Do |
| --- | --- |
| `SHORTCUT` | Look at the win with `show --place`, then put a sensor or wall on a suggested cell, raise `required`, or take a piece out of the tray |
| `LOOSE` | Exact amounts, a strict ring or a sensor; not walls along the path |
| `solution step … is not needed` | Remove the step and its tray piece |
| `the reference solution does not win` | `show --solve`, read the Targets table |
| `world … may not use …` | Another piece, or another world |
| `BAR: NOT MET` | Its "To make it harder" list, one item at a time |

"N or more" layouts is a lower bound: try `--deep`. "(hunt)" with a plain number is a finished count.

**The bar:** `check --deep` prints `BAR: MET`: a `PASS`, a player effort of at least **120 tries** and **one to three** layouts, fully counted. It is necessary, not sufficient; the effort is a rough model ([DIFFICULTY.md](DIFFICULTY.md)). Worlds built on amounts, planning or memory (Rooms, Eclipse, 45° worlds) stay below it on purpose.

**Reasoning before trying.** A level that can be worked out and scores below the bar is better than one that has to be swept. When `check` puts most of the effort into one move that "has to be tried to be seen" among hundreds, the player turns one piece through every cell and angle: that is random trying, whatever the grade. Use light nobody can picture only where the idea needs it.

**When to stop:**

- Six changes in a row without more effort or fewer layouts: start again at step 3 with another path, twice at most.
- After **20 runs of `check`**, or when the third idea is stuck: stop. If the best version has a `PASS`, 60 tries or more and at most 3 layouts, keep it and report it as below the bar, with the check's output. Otherwise delete the file and say that no level came out.
- Never claim a bar that isn't met, and never edit the tools, the tests or other levels to get there.

## Limits of the tools

- **Tray size:** the search costs about 300 times more per tray piece. No-shortcut is proved up to par 3; beyond, the hunt finds most shortcuts and proves nothing. Prefer par 2 to 4. `rotate` pieces are cheap.
- `check` does not try whether turning pre-placed pieces alone wins: try it yourself, and lock what would.
- **Bulbs and sunlight** make the check slow and amounts fuzzy: at most 3 tray pieces. "1 or more" layouts can hide dozens.
- **Glow stones** fade fast: a ring beside one gets about a tenth of its glow, three cells away a thirtieth. Keep `required` at 0.005–0.03, and raise a sensor's `limit` to 0.05 so that only beams trip it. Check that the level needs the stone.
- **Black holes** act from two cells away: at most 2 other tray pieces.
- **Polarizer-only levels** differ only in angles: close extra solutions with single free cells and tight amounts.
- If you need more than about five walls to get to three layouts, change the path. Remove rows and columns nothing uses.
