# The difficulty model

`npm run level -- check` estimates the **player effort**: how many tries a person needs to solve a level (`src/level/effort.ts`). It is fitted to one player's ratings (1 trivial to 5 very hard) and solve times of about 130 levels. It ranks levels like the ratings and like the times at 0.66 (Spearman). Use it to compare levels, not as a measurement. What makes levels hard is in [LEVEL-DESIGN.md](LEVEL-DESIGN.md).

| Grade | Effort (tries) | |
| --- | --- | --- |
| 1 | under 10 | trivial |
| 2 | 10–50 | easy |
| 3 | 50–120 | medium |
| 4 | 120–240 | hard (the bar) |
| 5 | 240 and more | very hard |

## The model

The simulated player builds the reference solution one move at a time, in the quickest order. Before each move they list every move they could make (each tray piece on each lit cell at each angle, each pre-placed piece turned; the same light counts once) and try them, the most promising first, until they make the right one.

- **Promising:** more rings with light on them, light nearer an unlit ring, no tripped sensor.
- **Foreseen** (light turned by a multiple of 15°): 0.15 of a try, judged almost exactly.
- **Amounts** can't be seen in advance: a foreseen move that leaves a ring short, or a strict one with a wrong colour, costs 0.3.
- **Unforeseen** (other angles, colour changes except by filters and colour mirrors, a piece two beams meet): a whole try, at a random place in the order. A glass shift lies between.
- **Dead ends:** a wrong move that looks better than the right one costs 2 tries more, except at the last move.
- **Glow** has no beams to follow: odd angles count as slanted, colour changes and two beams on a piece don't count.

## Known weaknesses

- **Overrated:** two beams on one piece, above all on colour mirrors.
- **Underrated:** amounts that have to be worked out, glass shifts that must add up, one mirror that serves two lasers.
- **Not seen:** planning, gates and dependence (Rooms), a second half to remember (Eclipse), moving `free` pieces, an intro that gives the answer away.

Rules that were tried and don't help: wrapped seams are harder to foresee; a day/night board judged one half at a time; dead ends that cost more the earlier they come, or that equally good moves lead into; learning a piece after its first try; light turned back by more than 90° counts as unforeseen.

## Improving it

Active time of a first solve is the best measure (it ranks levels like the ratings at 0.84): a median of 12 s for rating 1, 47 s for 2, about 2 minutes for 3, 4 to 5 minutes from 4 on. Replays are rated up to 2.5 lower, so prefer first-sight ratings.

1. The player turns on **Settings → Ask how hard levels feel**, plays, and saves **Settings → Backup → Save file**. The file explains itself (`about`).
2. `npm run ratings -- <file>` compares it with the model.
3. Where they disagree, change one rule or constant (`MODEL` in `effort.ts`) and compare again. Prefer a rule a player named over a constant that happens to fit. Add rules that don't help to the list above.
