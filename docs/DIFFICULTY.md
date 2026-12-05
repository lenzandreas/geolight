# How hard is a level?

`npm run level -- check` estimates how long a person needs to solve a level: the **player effort**, in tries. This page says where that estimate comes from and how to improve it. The code is `src/level/effort.ts`.

## What players reported

In December 2026 a player rated 21 levels they had played, from 1 (trivial) to 5 (very hard), and said what made them easy or hard. "Hard" meant: it took long to solve. The ratings are in `docs/difficulty-ratings.json`.

The challenge score used before (a 0–8 checklist: par 3 or more, decoys, exactly one layout, a step without progress, a greedy player that fails, exact amounts, a sensor trap) did not match these ratings. Of the ten rated levels that met its bar, seven were rated easy (1–2), and Too Much Red, one of the hardest, scored 2/8. What the player said instead:

- **Light you can't foresee makes a level hard.** All three rated grating levels, the prism level Blue Turns Back and the black-hole level Pulled Together were rated 4–5: "the angles in the grating are quite unpredictable". Mirrors, splitters, glass blocks, hot plates and polarizers were easy even when the solution used 30° or 60°: a slanted mirror is easy to picture.
- **One piece that two beams meet** is hard (Too Much Red, Blue Turns Back), and so is a piece that **changes the colours** (colour mirrors, prisms, filters in the right place).
- **An open board** is hard. Walls that leave a narrow way through make a level easy: The Long Way Up "was easy due to the blocks. There are only few ways it's possible to steer the laser through the hole." So niches and corridors, which close extra solutions, give the solution away.
- **Decoys** in the tray barely matter: they were "obviously useless".

## Second round: the app export of 4 December 2026

The same player rated 21 more levels in the app: 16 new ones (Stained Glass, Colour Mirrors, the first levels of Curved Light) and 5 they had rated before and now replayed. The ratings, with each level's first-solve time, board changes and hints, are in `docs/difficulty-ratings.json` under `pending`. They are not used by the test yet (see "Where the model stands" below).

| Level | Rating | First solve | Changes | Hints | Effort (model) |
| --- | --- | --- | --- | --- | --- |
| Close Company | 1 | 9 s | 3 | 0 | 27 |
| Lancet Window (shadow) | 1 | 25 s | 15 | 0 | 59 |
| Night Watch | 2 | 94 s | 41 | 0 | 3 |
| Eclipse | 2 | 46 s | 21 | 0 | 7 |
| Two for One | 2 | 109 s | 88 | 0 | 32 |
| Two Cells, Two Jobs | 2 | 110 s | 27 | 0 | 73 |
| Colour Separation (shadow) | 2 | 17 s | 4 | 0 | 13 |
| Blue Key | 2 | 47 s | 13 | 0 | 153 |
| Colour Trade | 2 | 50 s | 11 | 0 | 177 |
| Projector | 2 | 68 s | 27 | 0 | 86 |
| Green from Gold | 3 | 276 s | 70 | 0 | 7 |
| Blue Toll | 3 | 65 s | 26 | 0 | 57 |
| Pry Apart | 3 | 70 s | 26 | 0 | 43 |
| Rose Window | 4 | 427 s | 683 | 0 | 17 |
| Encore | 4 | 240 s | 76 | 0 | 70 |
| Green Thread | 4 | 55 s, then 150 s and a hint for 3 stars | 33 | 0 | 63 |
| Too Much Red (replay, was 4.5) | 2 | 94 s | 17 | 0 | 92 |
| Blue Turns Back (replay, was 4.5) | 3 | 211 s | 111 | 0 | 45 |
| Fine Tuned (replay, was 4.5) | 4 | 291 s | 231 | 1 | 236 |
| Quarter Turn in Red (replay, was 4.5) | 4 | 620 s | 642 | 1 | 219 |
| Pulled Together (replay, was 4.5) | 4 | 439 s | 191 | 2 | 189 |

What they show:

- **Colour mirrors are easy once the piece is known.** Five of the seven Colour Mirrors levels rated in the app were rated 2 and solved in about a minute, Colour Trade included, where two beams meet on one colour mirror. A colour mirror turns light by a 15° step and the player knows which colour goes which way: they reason it out instead of trying. The model rates these hard (Blue Key 153, Colour Trade 177) because it counts every colour change and every piece two beams meet as light that has to be seen. The colour rule should keep only what the player can't reason out (a prism or a grating, whose angles are unforeseen anyway).
- **Two beams on one piece is not hard on its own.** The evidence for it came from Too Much Red and Blue Turns Back; on replay they were rated 2 and 3, and Colour Trade (two beams on a colour mirror) was rated 2 on first sight.
- **Exact amounts made Encore hard.** Projector (2, 68 s) and Encore (4, 240 s) have the same lasers, mirror and colour mirrors. Encore adds half-power lasers, a gate held open by a solar cell and a splitter that has to share the light between the cell and the ring. The model rates Encore lower than Projector: it does not count working out amounts. A level that looks like one the player has just solved, where the known answer no longer delivers enough light, is a strong pattern.
- **Glass blocks whose shifts must add up are hard; a single block is not.** Rose Window (4, 683 board changes) and Green from Gold (3, 276 s) need two to four glass blocks whose small sideways shifts add up to thread a slit; nothing shows progress until the sum is right. Shared Pane (1.5) and Two Cells, Two Jobs (2) need one block: twelve angles to try. The model calls all of them easy because a shifted beam keeps its heading. Treating every shifted beam as unforeseen lifted Rose Window to 36 but Shared Pane to 66, the wrong way round: what is hard is combining several shifts, not one.
- **Unforeseen light is still the strongest.** Fine Tuned (grating), Quarter Turn in Red (grating), Pulled Together (black holes) and Green Thread (prism and black holes) stayed at 4 even on replay, with the longest times and the only hints.
- **Ratings fall with familiarity.** Too Much Red went from 4.5 to 2 and Blue Turns Back from 4.5 to 3 on replay, while the grating and black-hole levels stayed hard. A player who knows a mechanic rates its levels lower, and the first level that uses a new piece feels harder than it is. Prefer first-sight ratings, and put a world's hard levels after the player has met its pieces.
- **Close Company had an unintended solution.** It is meant to need a black hole, but turning one hot plate was enough, which is how it was solved in 9 seconds. Its rating describes that version. `check` reported par 1 with one layout: with an empty tray it does not try turning the pre-placed pieces. Since 5 December the hot plate those wins needed (h3) is fixed in place, so the level needs its black hole.
- **Time measures difficulty better than the model.** Over these 21 levels the total active time ranks them like the ratings with a Spearman correlation of 0.83, and the first solve's board changes with 0.77.

### Where the model stands

With all 37 rated levels the effort ranks them at a Spearman correlation of about 0.50, against 0.78 on the first 21; the test asks for 0.7. Removing the colour and two-beam rules puts no level rated 2 over the bar but leaves the agreement at about 0.5, and so does any single rule tried for glass shifts. The misses that remain are amounts (Encore), glass sums (Rose Window, Green from Gold) and an unintended solution (Close Company). The model builds the solution one move at a time and only judges whether each move looks better: it has no notion of a player reasoning about colours or amounts, nor of a move whose worth only shows once another move is made. Fixing that is a larger change than a constant. Until then, `ratings` holds the first 21 and `pending` the new ones.

## The model

The simulated player builds the reference solution one move at a time, in whichever order is quickest for them. Before each move they list every move they could make now: each tray piece on each cell the light reaches (for a black hole or a hot plate, near it), at each angle, and each pre-placed piece turned. Moves that leave the same light are counted once. Then they try moves, the most promising first, until they make the right one; at the last move any win ends the search. The effort is the expected number of tries, added up over the solution.

- **Most promising** means the board looks best afterwards: fuller rings, or light nearer an unlit ring, and no tripped sensor (`looksGood`). So a move that sends light away from the rings, or turns a piece out of the beam, is tried late.
- **Foreseen moves.** If the new light turns by a multiple of 15° (or bounces off a line at a multiple of 15°), the player pictures it before making the move: it costs 0.15 of a try, and they judge it almost exactly (a little less exactly when the turn is slanted).
- **Unforeseen moves.** Light at any other angle (gratings, prisms, lenses on a laser, black holes), light that leaves a piece in another colour, or a piece that two beams meet, has to be seen to be judged. Such a move costs a whole try, and the player can't tell beforehand whether it is promising: it lands at a random place in their order.
- **Diffuse light** (bulbs, sunlight) has no beams to follow; a lens or a dish gathering the glow is easy to picture, so odd angles there count as slanted, not unforeseen.
- **Open boards** need no rule of their own: every lit cell adds moves to try.

On the 21 rated levels the effort ranks the levels with a Spearman correlation of about 0.78, and no level rated 1–2 reaches the bar. Its main miss is Blue Turns Back (rated 4–5, effort about 45). The player also found sending light backwards counter-intuitive; a rule for light turned back by more than 90° was tried, but it also made slanted mirror levels look hard and lowered the agreement.

| Grade | Effort (tries) | Meaning |
| --- | --- | --- |
| 1 | under 8 | trivial |
| 2 | 8–25 | easy |
| 3 | 25–80 | medium |
| 4 | 80–160 | hard (the bar for a hard level is 80) |
| 5 | 160 and more | very hard |

The effort is a model fitted to one player's ratings of 21 levels. Use it to compare levels, not as a measurement.

## Collecting ratings in the app

For now the app asks for them. After a solve the win card asks "How hard did that feel?", with answers 1 (trivial) to 5 (very hard); tapping another answer later changes it. Every solve is also logged: active playing time, board changes, undos, resets, hints, pieces and stars. The time (`seconds`) runs only while the level is on screen and the page is visible, and a stretch without any input counts as at most two minutes, so breaks and a minimized browser don't count; `wallSeconds` is the plain clock time from first opening the level. Everything is kept in the browser's local storage (`geolight.save`), not in cookies, and is never sent anywhere. Resetting progress keeps it.

To get the data out, open Settings → Playtest data → **Export**, which saves `geolight-player-data-<date>.json`; **Copy** puts the same JSON on the clipboard instead. The file explains itself (`about`): `save.ratings`, `save.plays`, `save.levels` (best results), and `levels`, which says which world each level is in and where.

To use an export:

```bash
npm run ratings -- geolight-player-data-2026-12-03.json --dry-run   # look first
npm run ratings -- geolight-player-data-2026-12-03.json             # merge into docs/difficulty-ratings.json
npx vitest run tests/effort.test.ts
```

The table it prints puts each rating next to the first solve's time, changes, undos and hints: a level rated easy but solved slowly with many undos, or the other way round, is worth a question to the player. The question is switched by `ASK_DIFFICULTY` in `src/game/playtest.ts`; set it to `false` once there are enough ratings.

## Improving it

1. Ask players to rate levels they have played (1–5 and a reason). Prefer levels where the effort and your own guess disagree.
2. Add the ratings to `docs/difficulty-ratings.json` (from an app export: `npm run ratings -- <file>`).
3. Run `npx vitest run tests/effort.test.ts`. It checks that the effort ranks the rated levels like the players did and that the bar separates the easy from the hard ones.
4. If it fails, or a reason points at something the model ignores, change the rules or the constants in `MODEL` in `src/level/effort.ts` and check the agreement again. Change one thing at a time, and prefer a rule a player named over a constant that happens to fit.
