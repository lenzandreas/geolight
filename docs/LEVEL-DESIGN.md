# Designing challenging levels, step by step

This is a procedure for writing a new, hard level without being able to see the game and without doing optics in your head. The tools trace the light for you; your job is to make design choices and to react to what the tools print. Follow the steps in order. Do not skip the checks.

Read `docs/LEVELS.md` first for the file format (entity types, parameters, lock modes).

## The commands

```bash
npm run level -- list
npm run level -- pieces <world>
npm run level -- show <id or file.json> [--solve] [--place type@x,y@angle] [--turn id@angle]
npm run level -- check <id or file.json>
```

- `show` prints the board as text, with the light on it, a table of what every ring and sensor receives, and a list of every beam (where it starts, its direction, its colour and power, what it ends on). `--place` puts a piece on the board for this one picture only; it does not change the file. You can repeat `--place`. A piece with parameters is written `"filter:color=red@5,4@0"`.
- `check` tests the level and ends with `VERDICT: PASS` or `VERDICT: FAIL`, a numbered list of problems and a list of fixes. It takes up to a minute. Add `--deep` for a longer search on big levels.
- `--place` only works on an empty cell. To turn a piece that is already on the board, use `--turn id@angle` (the "Pieces on the board" table shows the ids).
- Coordinates and angles as in `docs/LEVELS.md`: `y` grows **down**; 0° = right, 90° = down, 180° = left, 270° = up.
- Mirrors and splitters: for a beam travelling **right**, angle 45 sends it **up** and angle 135 sends it **down**. For a beam travelling **left**, 45 sends it down and 135 sends it up. A splitter does the same with half of the light and lets the other half go straight on. For a beam travelling **up**, 45 sends it right and 135 sends it left; for a beam travelling **down**, 45 sends it left and 135 sends it right. Other angles (15, 30, 60, …) give slanted beams. If you are not sure, try the angle with `show --place` and look.
- Pieces turn in steps of 15°. Give pre-placed pieces angles that are multiples of 15.
- A ring is a disc of radius 0.32 in the middle of its cell. A slanted beam can cross a ring's cell and still miss the ring, so trust the Targets table, not the picture.
- A prism fans white light into a red, a green and a blue beam at slanted angles. Red and green leave close together; put a strict single-colour ring several cells away from the prism, where the beams have separated.
- A polarizer lets through cos² of the angle between the light's polarization and its own axis: 15° apart keeps 0.93, 30° keeps 0.75, 45° keeps 0.5, 60° keeps 0.25, 90° keeps nothing. Unpolarized light always loses half. Every reflection (mirror, splitter, edge) turns the axis α into −α, so 30° comes back as 150°.
- A polarizing cube (`polCube`) turns like a mirror but sorts by polarization: the 0° part goes straight on, the 90° part is mirrored, nothing is lost. For light at 0° it isn't there; for light at 90° it is a plain mirror. So it can merge two beams onto one line at full strength, and a second cube never divides what a first one has sorted, not even after mirrors (0° and 90° survive every reflection).

Never work out by hand where light goes. Run `show` and read it. (Working out polarizer amounts from the table above, to choose a `required`, is fine.)

## What makes a level hard

A level is hard when a player takes long to find the solution. It is not hard because the board has many pieces or many walls, and a level that meets every rule below can still be quick to solve. These are the things that work, judged by a player's ratings and reasons (`docs/DIFFICULTY.md`), roughly from most to least effective. `check` measures the ones marked (measured) with a simulated player, the **player effort**.

1. **Light the player can't picture** (measured). A grating, a prism, a lens in a laser beam or a black hole sends light off at angles nobody can work out in their head, so every placement has to be tried and looked at. Put such a piece at a step the solution can't do without, and let the board offer many places for it. A mirror, a splitter, a hot plate or a polarizer turns light by steps of 15°: a player pictures that before placing the piece, even at 30° or 60°. A slanted mirror solution on its own is not hard.
2. **Colours that change** (measured). A prism or a grating that sends each colour its own way makes the result hard to foresee: which colour goes where, and does the strict ring stay clean? A colour mirror or a filter on its own is not enough: once players know the piece they reason out which colour goes which way, and most Colour Mirrors levels are rated easy (`docs/DIFFICULTY.md`). Give colour mirror levels exact amounts or unforeseen light as well. The check counts every colour change as hard, so trust it less here.
3. **One piece, two beams** (measured). Two beams meet on one piece, which does a job for each: a mirror hit from two sides, light going through the same prism twice. Par lower than the number of things to do forces this. It is weak on its own (Colour Trade, since replaced, two beams on one colour mirror, was rated easy); it works with a piece whose light can't be pictured, like the prism in Blue Turns Back. The check overrates it.
4. **An open board** (measured). Every cell the light reaches is a place a player has to consider. Walls that leave one narrow way through, rings in niches, corridors that outline the path: they tell the player where the light must go and make a level easy. Keep the board open and close unwanted solutions with exact amounts, strict colours or sensors instead.
5. **A step that looks like a step back** (measured). The right move sends light away from all rings, takes light away from a ring, or turns a piece out of the beam. Players try such moves last.
6. **A tempting route that fails** (measured, as moves that look better than the right one). The direct route to a ring exists but breaks a rule: it crosses a sensor, brings too little light, brings a wrong colour to a `strict` ring, or needs one piece more than the tray has.
7. **Few solutions** (measured). If many layouts win, any reasonable try wins. One to three layouts at par.
8. **Exact amounts.** `required` just below what the right split delivers (½, ¼, ⅑, cos²), `strict` rings that off-colour light spoils, `each` rings that need a balanced mix, `pol` rings that need one polarization. Nearly right fails (measured, roughly: the simulated player can't tell in advance how much light arrives). Amounts the player has to work out are hard even when the light is easy to picture: Encore (rated 4) is Projector (rated 2) with half-power lasers and a solar-cell gate that takes its share. The check does not know how hard an amount is to work out, so a level built on it may show a low effort and still be hard.
9. **Throwing light away.** The solution needs a piece whose only job is to remove light: a filter in front of a strict ring, a mirror that steers a side beam away from a sensor.
10. **Order and dependence.** A gate that opens only while a solar cell is lit, so a share of the light has to be spent on the cell first.
11. **An unusual use of a piece.** A grating turned steeply loses one rainbow; a single-colour laser turns a prism into an odd-angle mirror; a black hole swings a beam right round; several glass blocks whose small sideways shifts must add up to thread a slit (Rose Window, rated 4: nothing shows progress until the sum is right; one block alone is easy). The check knows that a glass shift is hard to foresee, but not that several have to add up.
12. **Pre-placed pieces and decoys** (weak). Turning a pre-placed piece is quick to try, and players see through decoys in the tray quickly. A pre-placed piece that must be turned out of the beam is worth more (point 5) than one at a wrong angle.

Use two to four of these in one level, at least one of the first three. More than that and the level is confusing instead of hard.

### Patterns that work

These take players longest and are worth building on:

- **The sequel that breaks.** Repeat the board of the level just before with one change in the amounts (half-power lasers, a gate that takes a share, a stricter `required`), so the answer the player remembers looks right and fails. Encore after Projector. Points 6 and 8.
- **Glass sums on an open board.** Two or three glass blocks from the tray whose shifts add up to a slit's offset, on a board where the blocks could go in many places, not in a corridor. Rose Window's idea without the walls that give the cells away. Points 4 and 11.
- **Odd angles twice.** A prism or grating feeding a black hole, or a beam through a grating and then a lens, so neither the angle nor the bend can be pictured. Green Thread, Pulled Together and Fine Tuned stay hard even on replay. Points 1 and 2.
- **A grating with one piece and many angles.** Quarter Turn in Red takes ten minutes with a single piece: the whole difficulty is where and how steep. Par 1 on an open board is enough when the piece is one players can't picture. Points 1 and 4.

Things to know:

- **Glow is not light the player can't picture.** Sunlight through a prism or grating, glow stones and frosted glass are all rated easy. In a Glow world, get the difficulty from amounts, order and strict colours, or from a laser step (a grating or a lens in a laser beam) before the light turns into a glow.
- **Small rings close extra solutions at odd angles.** A ring with `"radius": 0.1` only takes light that comes within a tenth of a cell of its centre, so of the beams a lens, prism or grating sends off, only the right placement and angle hit it. In Crossfire it leaves 2 layouts instead of 7, without a wall. It does nothing against beams on the grid (mirrors, splitters), which pass through cell centres.
- **Don't name the spot in the intro.** Burning Glass tells the player that the lens goes where the two beams meet; it takes 10 seconds.
- **Sunlight that almost fills a ring.** In a Glow world a laser step can carry the difficulty while the sunlight sets the amount: Last Drop's sunlight fills a white ring to 92 %, and one colour from a grating in the laser beam has to finish it. Check that the sun is needed (remove it and see the level fail), or the level is a laser level in the wrong world.
- **Mirror-only boards stay medium.** With only mirrors every beam runs at a plain 15° step, so the first two points are out of reach; one mirror serving two lasers (Double Duty) is what is left, and the check puts it at about 20.

Before trusting a level, also check that turning its pre-placed pieces alone does not win: `check` does not try that with an empty tray. Lock a plate or mirror that would.

## Fun and surprise

Hard is not the same as fun. A level is hard when the player takes long; it is fun when that time ends in an *aha*: the player's picture of a piece breaks and a better one takes its place. A level that is only hard (a long search through angles, a hairline amount nobody can see) wears players out; a level with a good twist is remembered and shown to others. Aim for both: the 12 points above make the search long, the twist makes the end of it worth it.

What a good twist looks like:

1. **A piece does a job nobody expected of it.** The twist changes what a piece is *for*, not just where it goes. Examples: a prism turned the right way splits a single-colour beam in half (Fork of Glass, there is no splitter in the tray); a prism bends a one-colour laser like a crooked mirror, each colour by its own amount (Rendezvous); a splitter's reflection turns the polarization over, so one polarizer before the split serves a key and a ring that want different swings (Swing Door); a glass shift made before a fork reaches both beams, in opposite directions (Off by Two); one filter on a crossing colours two beams at once (Lattice, Crossed Colours). This is point 11 made the centre of the level.
2. **A first idea that is reasonable and fails in plain sight.** The player should try the obvious thing, see it *almost* work, and learn from how it fails: a ring at 94 %, a strict ring spoiled by one stray colour, a sensor lit by the short way round. Swing Door: matching the polarizer to the door leaves the key at 0.094 of the 0.1 it needs. Crossed Colours: splitting the yellow beam, the natural move, leaves the green ring short. A trap that fails silently (nothing lights at all) teaches nothing; a trap that fails by a little points at the twist. This is points 5, 6 and 8 working together.
3. **Fair: the twist follows rules the player can see.** Everything the solution relies on must be visible on the board or already known from earlier levels in the world. Don't let a level hinge on a difference the player can't see: in Off by Two, glass shifts of 0.072 and 0.083 cells look the same, so its slit accepts both.
4. **A clean solution.** The winning board should look simple, even elegant, once found: few pieces doing a lot (par lower than the number of jobs), a symmetric split, a beam that leaves a room and comes back. If the reference solution is a heap of pieces that happens to work, the level is a search, not a surprise.
5. **A twist on something familiar.** The best surprises reuse what the player already trusts: the board of the level before with one change (the sequel that breaks), a piece from early in the world asked to do something new, a pre-placed piece that is doing a good job and has to give it up (House Call).

What spoils the fun:

- **Pure search.** Sweeping a piece through every cell and angle until something lights is long but not interesting. Light the player can't picture (point 1) is good for difficulty; give the search a reason, so that the player who thinks finds it faster than the one who sweeps.
- **Hairline precision.** A ring of radius 0.1 or a slit gap of 0.02 closes extra solutions, but if the right placement and a wrong one look the same, the win feels like luck. Use small targets to close *other ideas*, not to make the right idea fiddly.
- **Decoys as the puzzle.** A decoy that tempts toward a real wrong idea (two filters that make green together, where one green filter on a crossing does it) is part of the twist; a decoy that is merely useless is noise.
- **Walls that do the thinking.** A corridor tells the player where the light goes and leaves nothing to discover.

Before building, write two sentences next to the idea of Step 1: **the twist** (what the player will realise) and **the trap** (what they will try first, and how it visibly fails). When the level is done, play it through in your head as a newcomer: does the trap come first, does it fail by a little, and does the solution make sense the moment it is seen? If you can't name the twist, the level isn't finished, however high its effort.

## The procedure

### Step 1. Choose the world and the idea

```bash
npm run level -- list
npm run level -- pieces <world>
```

Pick a world. Read two of its later levels with `show <id> --solve` to see what is normal there. Then write down, in one sentence, the idea: which items from the list above the level will use. Example: "Two beams cross on one colour mirror (3), which sends the red one off at a slant to a strict ring, while a red colour mirror in the tray looks like the right piece (2)."

Then write the twist and the trap (see "Fun and surprise"). Example: twist "the prism, turned 60°, splits the green beam in half"; trap "the player looks for a splitter, then tries the prism as a mirror and fills only one ring".

Pick an id (lower-case words with hyphens) that `list` does not show yet.

### Step 2. Write a bare board

Create `src/levels/<world>/<id>.json` with only the grid, the source and an empty tray. Grids of 9×7 to 12×9 work well.

```json
{
  "schema": 1,
  "id": "my-level",
  "name": { "en": "My Level", "de": "Mein Level" },
  "intro": { "en": "…", "de": "…" },
  "grid": { "w": 10, "h": 7 },
  "entities": [
    { "type": "laser", "x": 0, "y": 3, "angle": 0 }
  ],
  "inventory": [],
  "solution": []
}
```

### Step 3. Build the solved board by experiment

Add the solution's pieces one at a time with `--place`, looking at the picture after each one:

```bash
npm run level -- show src/levels/<world>/<id>.json --place splitter@3,3@45
npm run level -- show src/levels/<world>/<id>.json --place splitter@3,3@45 --place mirror@3,0@45
```

Keep going until the light travels a path you like, with 2 to 4 pieces. Make the path turn, split or change colour at every piece: a piece the light merely passes is not part of the puzzle.

### Step 4. Put the rings where the light ends

Read the "Beams" list of your last `show`. For every beam that should be a goal, add a ring (`sink`) in the cell where it ends or in an empty cell it passes through. Set `required` to about 90% of the beam's total power (the list shows it), so that the ring fills but a weaker beam would not. This is a starting value: if `check` later shows unwanted solutions that bring a little less light, raise `required` to just under what your solution delivers. If the beam has one colour, give the ring that `color` and `"strict": true`.

Then copy your `--place` pieces into the file twice:

- into `"solution"`, as `{ "type": "mirror", "x": 3, "y": 0, "angle": 45 }` (include `"params"` for pieces that have them),
- into `"inventory"`, as counts: `{ "type": "mirror", "count": 2 }`.

Run `show <file> --solve`. Every ring must say `FULL` and the result must say `SOLVED`. If not, fix the rings, not the physics.

### Step 5. Add the difficulty

Now apply the idea from step 1. Change one thing at a time and run `show <file> --solve` after each change to confirm the solution still wins.

| To get | Do this |
| --- | --- |
| a tempting route that fails | Run `show <file>` with the obvious wrong placement. Put a `sensor` on a cell that only this wrong light crosses. |
| a step without progress | Arrange the path so that the first piece the light meets sends it away from all rings. |
| one piece, two jobs | Move a ring or the source so that two beams of the solution cross in one cell, and put the piece there. |
| decoys | Add one or two pieces to `"inventory"` that the solution does not use, and set `"par"` to the number of pieces in the solution. |
| exact amounts | Lower or raise `required` until it is just under what the solution delivers. |
| light that can't be pictured | Make a step of the solution depend on a grating, a prism, a lens in a laser beam or a black hole, or on a colour change. Check where its light really goes with `show --place`. |
| a misleading pre-placed piece | Move one solution piece from the tray to `"entities"` with an `"id"`, `"lock": "rotate"` and a wrong `"angle"`; change its solution step to `{ "id": "m1", "x": …, "y": …, "angle": … }`. |

Write the `intro` (English and German): one or two sentences that hint at the idea but do not say where pieces go.

### Step 6. Check, fix, repeat

```bash
npm run level -- check src/levels/<world>/<id>.json
```

Work through the problems it lists, top to bottom. After every change run `show <file> --solve` (the solution must still win), then `check` again.

| The check says | What it means | What to do |
| --- | --- | --- |
| `SHORTCUT: the level can be won with N tray piece(s)` | A player can win with fewer pieces than par. The check prints such a solution. | Look at it with `show <file> --place …`. Then put a wall or sensor on one of the cells the check suggests, or raise a ring's `required`, or remove a piece from the tray. |
| `LOOSE: N different layouts win at par` (the verdict is PASS, but the bar can't be met) | Too many different solutions. The `other:` lines show some. | Block them with exact amounts, a `strict` ring or a sensor. Avoid walls that outline the solution's path: they make the level easy. |
| `solution step … is not needed` | Your own solution has a spare piece. | Remove that step and that tray piece. |
| `the reference solution does not win` | A ring is not full or a sensor is lit. | Run `show <file> --solve` and read the Targets table. |
| `world … may not use …` | The piece belongs to a later world. | Use another piece, or move the file to a world that allows it. |
| `BAR: NOT MET (…)` | Sound, but not hard enough yet. The brackets say what is missing. | Apply the "To make it harder" list, one item at a time. |

A wall that blocks an unwanted solution can also block yours, and a new decoy can open a new shortcut. That is why every change is followed by `show --solve` and `check`.

Reading the rest of the output:

- `Par solutions: N or more (the search ran out of time …)` means the count is a lower bound. Run `check <file> --deep` once at the end to search longer.
- `Par solutions: N (hunt)` means the exact search stopped early (out of time, or at its cap of 40 solutions, which a single layout fills easily when a filter wins at almost every angle) and the hunt then covered its whole space. That count is finished and counts towards the bar.
- `other:` lines are different winning layouts. A solution that differs only in stray light, or in a filter slid along its beam, is not listed. A second `strict` ring on the unwanted light is another way to remove one.
- `Player effort: about N tries` is how long a simulated player needs (`docs/DIFFICULTY.md`). Below it, one line per move of the solution: the tries it takes and how many moves the player could make at that point. "(has to be tried to be seen)" marks a move whose light the player can't picture; the other moves they foresee, which costs them little. A cheap line is a step that gives nothing away: make it depend on light that can't be pictured, or open the board around it. The grade runs from 1 (trivial) to 5 (very hard); 4 is hard. It is a model fitted to one player's ratings, not a guarantee that people find the level hard. The `BAR:` line tells you whether the level is hard enough.

**The bar.** The level is finished when `check <file> --deep` prints `BAR: MET`. That needs a `PASS`, a player effort of **120 tries or more** (grade 4), and **one to three** winning layouts with the count finished (not "or more"). Use the plain `check` while you work and `--deep` (it can take a few minutes) when the plain check looks good. Only checks of your own level count towards the limit below.

**When to change course, and when to give up.** The bar is high on purpose, and not every idea reaches it. Keep a count of your `check` runs (with and without `--deep`).

- If six changes in a row have not raised the player effort or lowered the layout count, the idea does not work on this board. Start again at step 3 with a different path. You may start again twice.
- After **20 runs of `check`** in total, or when the third idea is also stuck, stop. Do not keep trying, and do not lower the bar by editing the tools or the tests.
- When you stop without `BAR: MET`: if your best version got `PASS` with a player effort of 60 tries or more and at most 3 layouts, keep that file and report it as "below the bar", with its check output. Otherwise delete the file and report that no level was produced. Both are acceptable results. A level that falsely claims to meet the bar is not.

### Step 7. Register and test

Add the id to the `levels` list of its world in `src/levels/worlds.json`. The list is ordered from easy to hard; a challenging level goes near the end. Then:

```bash
npm test
```

All tests must pass. Do not edit other levels, the tests or the tools to make them pass.

## Limits you need to know

- **Tray size.** The check proves that no shortcut exists as long as par is 3 or less. From par 4 on it switches to a hunt, which finds most shortcuts but proves nothing. Prefer par 2 to 4 and get the difficulty from the list above, not from more pieces. Pieces with `"lock": "rotate"` are cheap to check, so use them freely.
- **Bulbs and sunlight** (diffuse light) make the check slow and the amounts fuzzy. Use lasers unless the world is about gathering light (lenses, concave mirrors); in those worlds keep the tray at 3 pieces or fewer.
- **Glow stones** (`phosphor`) shine all round, so their light fades fast: a ring next to a stone gets about a tenth of its glow, one three cells away a thirtieth. Feed stones strongly (a band of sunlight, a prism beam, a laser), keep rings close or gather the glow with a lens, and keep `required` small (0.005–0.03). Off-colour light only spoils a strict ring above 0.02, so stone glow rarely does; to keep strong beams off a ring, use sensors with a raised `limit` (0.05) that beams trip and glow does not. `show` lists what each stone catches and gives out. The effort model sees a stone as a lamp the player can picture, so stone moves rate as cheap. A stone is also a light-eater: put into a beam that would spoil a strict ring, it swallows the wrong colour and glows the right one (Full Spectrum). White sunlight holds green itself, so a prism can fill a green ring without the stone; with blue sunlight only the stone can (Up and Over). Ask for more than a stone in the open sunlight gives, or it needs no prism. With sunlight the check often stops at "1 or more" layouts, which can hide dozens.
- **Black holes** act from two cells away. Keep them out of trays with more than 2 other pieces.
- **Polarizer-only levels** differ only in angles and in how many polarizers fit on a stretch of beam. Walls that leave a single free cell, and tight `required` values, are what remove extra solutions there.
- **Walls.** A few walls that shape the idea are good. Walls that outline the solution's path make it easy to find, and so does a board with few lit cells. If you need more than about five walls to get down to three layouts, the idea is too loose: change the path instead.
- A level is not better for being bigger. If a row or column of the grid is empty in the solved picture and holds no decoy route, remove it.
