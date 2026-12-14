# How hard is a level?

`npm run level -- check` estimates how long a person needs to solve a level: the **player effort**, in tries. This page says where that estimate comes from and how to improve it. The code is `src/level/effort.ts`.

## What players reported

One player rated levels from 1 (trivial) to 5 (very hard) in December 2026, in three rounds; "hard" meant it took long. The ratings are in `docs/difficulty-ratings.json`: `ratings` holds the first 21, `pending` the 80 of the app exports of 4 and 14 December, with the first solve's active time, board changes and hints. What makes levels hard or easy is folded into the 12 points of `docs/LEVEL-DESIGN.md`. More findings:

- **Ratings fall with familiarity:** replays were rated up to 2.5 lower. Prefer first-sight ratings; the import keeps a level's first rating and notes a later one as `replayRating`.
- **Time is the better measure:** over 80 timed first solves, active time ranks the levels like the ratings (Spearman 0.84), and so do board changes (0.79). Rated 1: a median of 12 s; 2: 47 s; 3: about 2 minutes; 4 and more: 4 to 5 minutes.
- **Glow is easy to picture.** Every Glow world the player tried was rated easy, whatever bent the light: sunlight through a prism or a grating (Sunbow, five levels rated 1, solved in 5 to 30 s), glow stones (Afterglow, 1–2) and frosted glass (Haze, all 2 but one). A glow fans out on its own, so where its colours go is no surprise, and wide bands and big rings forgive a lot.
- **An intro that names the spot gives the level away.** Burning Glass ("one lens … exactly where they meet") was solved in 10 s.
- **Amounts stay hard and unmeasured.** Nothing to Spare (Shares, rated 4, 6 minutes) is two splitters and two lasers of unequal power; the model sees a few foreseen mirror turns.
- **Colour mirrors stay overrated.** Blue Key, Colour Trade and Projector: rated 2, solved in about a minute, effort 85 to 180.

### Where the model stands

On the first 21 levels the effort agrees with the ratings at about 0.78 (the test asks for 0.7); with all 96 rated levels at about 0.57 (no test checks this: the second-round ratings only guide changes to the model), and with the active time at about 0.57. It overrates colour mirrors and two beams on one piece, and it misses amounts, glass sums and wins that come from turning pre-placed pieces alone (Close Company, since fixed). The model builds the solution one move at a time and only judges whether each move looks better: it has no notion of reasoning about colours or amounts, nor of a move whose worth only shows after another one. Fixing that is a larger change than a constant.

Changes tried against the 96 ratings:

- **Glow counted as glow** (kept). Only bulbs and sunlight used to count as diffuse light, and for the whole level; light from glow stones and frosted glass, and a prism or grating in sunlight, counted as light that must be tried. Now every beam that stands for a glow is judged as one: odd angles there are only slanted, and colour changes and two beams on a piece don't count. Agreement with all ratings rose from 0.38 to 0.57; the first 21 are unchanged.
- **Learning a piece** (dropped). Once a player has seen what a prism does at one angle in one beam, sliding it along that beam is easy to picture. Counting only the first such placement as a try raised the agreement with time to 0.61 but lowered it with the ratings (0.54) and with the first 21 (0.56).
- **No colour rule, or no two-beam rule** (dropped). Without the colour rule the agreement fell to 0.50 (the first 21 to 0.51); without the two-beam rule it rose a little (0.59) but Colour Mirrors levels stayed overrated. Neither is worth it alone.

## The model

The simulated player builds the reference solution one move at a time, in whichever order is quickest for them. Before each move they list every move they could make now: each tray piece on each cell the light reaches (for a black hole or a hot plate, near it), at each angle, and each pre-placed piece turned. Moves that leave the same light are counted once. Then they try moves, the most promising first, until they make the right one; at the last move any win ends the search. The effort is the expected number of tries, added up over the solution.

- **Most promising** means the board looks best afterwards: fuller rings, or light nearer an unlit ring, and no tripped sensor (`looksGood`). So a move that sends light away from the rings, or turns a piece out of the beam, is tried late.
- **Foreseen moves.** If the new light turns by a multiple of 15° (or bounces off a line at a multiple of 15°), the player pictures it before making the move: it costs 0.15 of a try, and they judge it almost exactly (a little less exactly when the turn is slanted).
- **Unforeseen moves.** Light at any other angle (gratings, prisms, lenses on a laser, black holes), light that leaves a piece in another colour, or a piece that two beams meet, has to be seen to be judged. Such a move costs a whole try, and the player can't tell beforehand whether it is promising: it lands at a random place in their order.
- **Glow** (bulbs, sunlight, glow stones, light scattered by frosted glass) has no beams to follow; a lens or a dish gathering it, or a prism fanning it, is easy to picture. Odd angles in a glow count as slanted, not unforeseen, and colour changes and two beams on a piece don't count for it. The rule is per beam: a laser beam in a level with sunlight is still judged as a beam.
- **Open boards** need no rule of their own: every lit cell adds moves to try.

No level rated 1–2 in `ratings` reaches the bar. A rule for light turned back by more than 90° was tried and dropped: it made slanted mirror levels look hard.

| Grade | Effort (tries) | Meaning |
| --- | --- | --- |
| 1 | under 8 | trivial |
| 2 | 8–25 | easy |
| 3 | 25–80 | medium |
| 4 | 80–160 | hard (the bar for a hard level is 80) |
| 5 | 160 and more | very hard |

The effort is a model fitted to one player's ratings (21 levels closely, 96 loosely). Use it to compare levels, not as a measurement.

## Collecting ratings in the app

For now the app asks for them. After a solve the win card asks "How hard did that feel?", with answers 1 (trivial) to 5 (very hard); tapping another answer later changes it. Every solve is also logged: active playing time, board changes, undos, resets, hints, pieces and stars. The time (`seconds`) runs only while the level is on screen and the page is visible, and a stretch without any input counts as at most two minutes, so breaks and a minimized browser don't count; `wallSeconds` is the plain clock time from first opening the level. Everything is kept in the browser's local storage (`geolight.save`), not in cookies, and is never sent anywhere. Resetting progress keeps it.

To get the data out, open Settings → Playtest data → **Export**, which saves `geolight-player-data-<date>.json`; **Copy** puts the same JSON on the clipboard instead. The file explains itself (`about`): `save.ratings`, `save.plays`, `save.levels` (best results), and `levels`, which says which world each level is in and where.

To use an export:

```bash
npm run ratings -- geolight-player-data-2026-12-03.json --dry-run   # look first
npm run ratings -- geolight-player-data-2026-12-03.json             # merge into docs/difficulty-ratings.json
npx vitest run tests/effort.test.ts
```

New ratings go to `pending`; moving them into `ratings` (the set the first test holds tightly) is a deliberate edit. The table it prints puts each rating next to the first solve's time, changes, undos and hints: a level rated easy but solved slowly with many undos, or the other way round, is worth a question to the player. The question is switched by `ASK_DIFFICULTY` in `src/game/playtest.ts`; set it to `false` once there are enough ratings.

## Improving it

1. Ask players to rate levels they have played (1–5 and a reason). Prefer levels where the effort and your own guess disagree.
2. Add the ratings to `docs/difficulty-ratings.json` (from an app export: `npm run ratings -- <file>`).
3. Run `npx vitest run tests/effort.test.ts`. It checks that the effort ranks the rated levels like the players did (the first 21, in `ratings`) and that the bar separates the easy from the hard ones.
4. If it fails, or a reason points at something the model ignores, change the rules or the constants in `MODEL` in `src/level/effort.ts` and check the agreement again. Change one thing at a time, and prefer a rule a player named over a constant that happens to fit.
