# Galaxies

A galaxy groups worlds by one idea and has no say in progress. Which world is where: `npm run level -- list`. Each level's twist and trap: `grep '<level id>' docs/TWISTS.md`. Board rules in level files: [LEVELS.md](LEVELS.md).

| Galaxy | Idea | Board rule |
| --- | --- | --- |
| Beams | Where does the laser go? | — |
| Glow | Diffuse light (bulbs, sunlight), and what gathers it | — |
| Echo | The border is a mirror | `"edges": "mirror"` |
| Loop | The border is a door | `"edges": "wrap"` |
| Rooms | Plan the light's way through a house | `"rooms": true` in `galaxies.json` |
| Eclipse | What do I save for the night? | `"dayNight": true` |

Decisions that hold everywhere:

- Echo, Loop and Eclipse bring a rule, not a piece. Their worlds build on known pieces, or bring one in again as a theme.
- **Every edge crossing or bounce keeps half the light.** Otherwise stray light would go round for ever and fill rings by accident; and halves can be counted.
- **45° worlds** (`"rotationStep": 45`: Chain Reaction, Secret Passages, Roundabout, all of Eclipse, most of Shares, Whispers and Sorting Office) are meant to be solved by thinking: every beam runs along rows, columns and diagonals. Their effort numbers are low on purpose.

## Beams: pieces in unexpected roles

- A **prism** at 15° or 105° turns a level white beam by exactly 90° without a rainbow, about 0.39 cells beside its middle. At 0° it forks a beam through its middle into two white halves, 60° up and 60° down; shifted a little, all of it goes to one side.
- **Glass** is a mirror near its edge: light entering beside a corner is reflected inside. On a crossing it shifts both beams; after an odd number of mirrors a shift is turned over. At 45° its corner splits a beam from a cell's centre in two: use 15°, 30°, 60° or 75°.
- A **mirror** turns the swing α into −α for nothing: that parts two colours at a splitter, turns 45° into 135° without loss, and makes a disc at 45° in front of it a one-way street.
- **Colour mirror and polarizing cube** each join two beams without loss if they differ in colour or in swing. Lying flat they send their part back the way it came. Both work on both faces.

## Glow

- **Coloured lamps** (Coloured Shadows) light everything, so the puzzle is what to take away. A ring is spoiled by any colour above its `limit`, so a shadow has to cover it, and a shade works best where the lines of several lamps cross. Rings, sensors and mirrors cast shadows too. Mirrors, lenses and panes earn their place by their shadow as well as by their light.
- A rainbow of sunlight that only has to reach its rings is no puzzle: give a piece another job.
- A narrow sun (`"width": 0.6`) keeps the colours apart; its rings need a small `radius` (0.2) and little light (0.05–0.15).
- A lens (f 2) behind a grating changes the order of the colours; none was found that makes them white again.

## Echo

- A single ring soaks up nearly all the light: share it out among several strict rings and count bounces.
- Good levels use a piece twice: light bounces off the border, comes back to the same piece and is sent somewhere new. A segment's `parent` links show this.
- A polarizer in front of the border is a volume knob for the echo: the bounce turns the axis over, so it lets back all of it at 0° and 90°, a quarter at 30°, nothing at 45°.

## Loop

- The beam keeps its direction, so the right move often sends light away from the rings. A ring's `required` says how many seams the light may cross.
- A black hole's pull reaches across the seam.
- Sums of splitter laps (½ + ⅛) make weak levels; sums of a grating's or prism's lines make good ones.
- A piece meets what it let past again from behind, a lap later and at half power.

## Rooms

Large boards (at least 140 cells, two or more rooms of 25+ cells) where light goes from room to room through doorways, slits, gates and fibres. The difficulty is the **plan**: which route, which room gets which piece and how much light. So these levels avoid light nobody can picture, and use points 3, 5, 6, 8, 9 and 10 of LEVEL-DESIGN.md.

- **The rooms are open, the building is not.** Several pieces could go anywhere in a room, and the floor plan has more than one way through. One route is a corridor, and corridors are easy.
- **Gates have no memory:** the result depends on the board, not on the order of moves.
- **Doorways don't show how much light passes:** that would give the shares away.
- A fibre adds up what enters its mouth, so the share to send into it is the problem.
- Prism, colour mirror and polarizer come back one per world, as planning tools: the prism splits a budget, the polarizer is an exact dimmer.
- Use slits as doors where the plan matters: only straight and 45° beams from a cell's centre fit through.
- **One door between rooms** (One Door Only): the route is given, and the puzzle is how to get through each room with a tray that lacks the obvious piece. All rooms share the tray. A dead end needs a reason: guards on the short way, or a lamp in its doorway facing in.

**Testing.** The solver doesn't reach these boards, and the effort model doesn't apply. `npm run level -- rooms <id>` prints the floor plan and the solution's plan (how much light crosses which doorway), searches shortcuts room by room and hunts for other plans; what its search proves is printed at the end. Aim for **one plan at par**, no shortcut, and a tempting plan that fails. If it finds a shorter layout with the same plan, take it as the solution. A hunt that finds nothing proves little: long detours look like no progress. Playtests are the real measure.

**Display.** The board zooms and pans on every level that doesn't fit; large rooms levels open on the floor plan, and a tap on a room glides into it (`src/ui/play/camera.ts`). A rooms level left half done keeps its board (`src/game/boardSaves.ts`).

## Eclipse

One layout has to solve a day and a night. Lasers shine by day only; fixed moonstones catch light by day and send it out by night as one beam, all the light the night has. The pieces stay, so the night's beam meets them from another side.

- **Stones are fixed:** if the player could aim them, the direct line to a ring would nearly always win.
- **The day must charge the night.** With a laser for each half, a level is two small puzzles on one board.
- Let day pieces stand in the night's way. Check that the day can be solved in ways that leave the night dark; drop a level whose natural day is most of the solution.
- What the stones make possible: light runs backwards and leaves splitters on their fourth side; the way into a stone may block its way out; a stone adds beams up and forgets their polarization; each half has to pay for its own doors, and a shut door is a free wall.
- **Sunstones** pay the day with the night. They give half back, or a loop of moonstone and sunstone would grow for ever. The first morning they are dark; the tracer then repeats day and night until nothing changes, so sums of a loop (½ + ⅛ + …) are what the rings get. Let the loop matter: without it a ring should miss by a visible amount.
- A polarizer tells the halves apart: along the laser's swing it is clear by day, across it shut, and by night it is half open either way.
