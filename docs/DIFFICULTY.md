# How hard is a level?

`npm run level -- check` estimates how long a person needs to solve a level: the **player effort**, in tries. This page says where that estimate comes from and how to improve it. The code is `src/level/effort.ts`.

## What players reported

In December 2026 a player rated 21 levels they had played, from 1 (trivial) to 5 (very hard), and said what made them easy or hard. "Hard" meant: it took long to solve. The ratings are in `docs/difficulty-ratings.json`.

The challenge score used before (a 0–8 checklist: par 3 or more, decoys, exactly one layout, a step without progress, a greedy player that fails, exact amounts, a sensor trap) did not match these ratings. Of the ten rated levels that met its bar, seven were rated easy (1–2), and Too Much Red, one of the hardest, scored 2/8. What the player said instead:

- **Light you can't foresee makes a level hard.** All three rated grating levels, the prism level Blue Turns Back and the black-hole level Pulled Together were rated 4–5: "the angles in the grating are quite unpredictable". Mirrors, splitters, glass blocks, hot plates and polarizers were easy even when the solution used 30° or 60°: a slanted mirror is easy to picture.
- **One piece that two beams meet** is hard (Too Much Red, Blue Turns Back), and so is a piece that **changes the colours** (colour mirrors, prisms, filters in the right place).
- **An open board** is hard. Walls that leave a narrow way through make a level easy: The Long Way Up "was easy due to the blocks. There are only few ways it's possible to steer the laser through the hole." So niches and corridors, which close extra solutions, give the solution away.
- **Decoys** in the tray barely matter: they were "obviously useless".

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
