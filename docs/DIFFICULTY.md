# How hard is a level?

`npm run level -- check` estimates how long a person needs to solve a level: the **player effort**, in tries. This page says where that estimate comes from and how to improve it. The code is `src/level/effort.ts`.

## What players reported

The estimate rests on one player's ratings of about 130 levels, from 1 (trivial) to 5 (very hard, meaning it took long), and on the time, board changes and hints of their first solves. The ratings are not kept in the repository; an export can be compared with the model at any time (below). What makes levels hard or easy is in the 12 points of `docs/LEVEL-DESIGN.md`. What else they show:

- **Ratings fall with familiarity:** replays are rated up to 2.5 lower. Prefer first-sight ratings.
- **Time is the better measure:** over 80 timed first solves, active time ranks the levels like the ratings (Spearman 0.84), and so do board changes (0.79). Rated 1: a median of 12 s; 2: 47 s; 3: about 2 minutes; 4 and more: 4 to 5 minutes.
- **Glow is easy to picture.** Glow worlds are rated easy, whatever bends the light: sunlight through a prism or a grating (Sunbow, five levels rated 1, solved in 5 to 30 s; most are since replaced, see `docs/SUNBOW.md`), glow stones (Afterglow, 1–2) and frosted glass (Haze, all 2 but one). A glow fans out on its own, so where its colours go is no surprise, and wide bands and big rings forgive a lot.
- **An intro that names the spot gives the level away.** Burning Glass ("one lens … exactly where they meet") takes 10 s.
- **Working out amounts is hard.** Nothing to Spare (Shares, rated 4, 6 minutes) is two splitters and two lasers of unequal power. The model (11 tries) knows that amounts can't be seen in advance, not that these have to be calculated.
- **Glass shifts are hard.** Off by a Hair (rated 5, 17 minutes) and Rose Window (rated 4, 7 minutes) turn on where a glass block shifts a beam to.
- **Colour mirrors that two beams meet stay overrated.** Colour Trade (since replaced, see `docs/BEAMS-IDEAS.md`) and Projector: rated 2, solved in about a minute, effort about 155.

### Where the model stands

The effort agrees with the ratings at 0.66 (Spearman, 123 levels) and with the active time at 0.66 (109 levels), each level as it was when it was played. Its rules were chosen with all of these in view. 30 of the levels were played after the rules before these had been fitted; on them the agreement rose from 0.59 to 0.71 (ratings) and from 0.65 to 0.75 (time). No test holds the model to these numbers: they guide changes to it.

It still overrates two beams on one piece, and underrates amounts that have to be worked out (Nothing to Spare), several glass shifts that must add up (Rose Window) and one mirror that serves two lasers (Double Duty). The model builds the solution one move at a time: it has no notion of reasoning about colours or amounts, nor of a move whose worth only shows after another one. It cannot read an intro that gives the answer away (Burning Glass).

What each rule adds, as the mean agreement with ratings and times without it (0.647 with all of them, in a quicker copy of the model):

| Without | Agreement |
| --- | --- |
| amounts can't be seen in advance | 0.611 |
| two beams on one piece | 0.611 |
| dead ends | 0.625 |
| near misses cost more | 0.637 |
| glass shifts | 0.638 |
| filters and colour mirrors sort without surprise | 0.645 (next to nothing) |

Rules that don't help, so they are left out:

- **Light crossing a wrapped seam is harder to foresee:** no change (0.661 with and without, 11 levels on wrapped boards).
- **The player judges a day/night board by one half at a time:** no better, and worse if they look at the better half. Only eight such levels have been rated, all of them prototypes.
- **A dead end costs more the more pieces are left**, or **moves that look equally good lead into dead ends too:** slightly worse.
- **Learning a piece** (only the first placement of a prism along a beam counts as a try): with the earlier rules, better for the times and worse for the ratings.
- **Light turned back by more than 90° counts as unforeseen:** makes slanted mirror levels look hard.

## The model

The simulated player builds the reference solution one move at a time, in whichever order is quickest for them. Before each move they list every move they could make now: each tray piece on each cell the light reaches (for a black hole or a hot plate, near it), at each angle, and each pre-placed piece turned. Moves that leave the same light are counted once. Then they try moves, the most promising first, until they make the right one; at the last move any win ends the search. The effort is the expected number of tries, added up over the solution.

- **Most promising** means the board looks best afterwards: more rings with light on them, or light nearer an unlit ring, and no tripped sensor (`looksGood`). So a move that sends light away from the rings, or turns a piece out of the beam, is tried late.
- **Foreseen moves.** If the new light turns by a multiple of 15° (or bounces off a line at a multiple of 15°), the player pictures it before making the move: it costs 0.15 of a try, and they judge it almost exactly (a little less exactly when the turn is slanted).
- **Amounts.** The player sees that light will reach a ring, not how much: a ring with too little light looks as good as a full one. Only making the move shows it, so a foreseen move that leaves a ring short, or a strict one with a wrong colour in it, costs 0.3.
- **Dead ends.** Before the last move, a wrong move that looks better than the right one (and better than the board does now) leads the player on: they build on it and have to come back. That costs 2 tries more.
- **Unforeseen moves.** Light at any other angle (gratings, prisms, lenses on a laser, black holes), light that leaves a piece in another colour (except a filter or a colour mirror, whose colours players reason out), or a piece that two beams meet, has to be seen to be judged. Glass that shifts a beam sideways is one step harder to foresee than a plain turn. Such a move costs a whole try, and the player can't tell beforehand whether it is promising: it lands at a random place in their order. Moves that look equally good are tried in random order.
- **Glow** (bulbs, sunlight, glow stones, light scattered by frosted glass) has no beams to follow; a lens or a dish gathering it, or a prism fanning it, is easy to picture. Odd angles in a glow count as slanted, not unforeseen, and colour changes and two beams on a piece don't count for it. The rule is per beam: a laser beam in a level with sunlight is still judged as a beam.
- **Open boards** need no rule of their own: every lit cell adds moves to try.

| Grade | Effort (tries) | Meaning |
| --- | --- | --- |
| 1 | under 10 | trivial |
| 2 | 10–50 | easy |
| 3 | 50–120 | medium |
| 4 | 120–240 | hard (the bar for a hard level is 120) |
| 5 | 240 and more | very hard |

Of the 20 levels rated 4 or more, 12 meet the bar; so do 6 of the 79 rated 2 or less. The effort is a model fitted to one player's ratings (about 130 levels, loosely). Use it to compare levels, not as a measurement.

## Collecting ratings in the app

After a solve the win card asks "How hard did that feel?", with answers 1 (trivial) to 5 (very hard); tapping another answer later changes it. Every solve is also logged: active playing time, board changes, undos, resets, hints, pieces and stars. The time (`seconds`) runs only while the level is on screen and the page is visible, and a stretch without any input counts as at most two minutes, so breaks and a minimized browser don't count; `wallSeconds` is the plain clock time from first opening the level. Everything is kept in the browser's local storage (`geolight.save`), not in cookies, and is never sent anywhere. Resetting progress keeps it.

To get the data out, open Settings → Playtest data → **Export**, which saves `geolight-player-data-<date>.json`; **Copy** puts the same JSON on the clipboard instead. The file explains itself (`about`): `save.ratings`, `save.plays`, `save.levels` (best results), and `levels`, which says which world each level is in and where.

To compare an export with the model:

```bash
npm run ratings -- geolight-player-data-<date>.json
```

It stores nothing. It prints each rated campaign level, sorted by rating, with the first solve's active time, board changes and hints next to the effort and grade, then how well the effort ranks the levels like the ratings and like the times (Spearman). A level rated easy but solved slowly, or the other way round, is worth a question to the player; a level whose rating and effort disagree shows where the model is wrong. The question is switched by `ASK_DIFFICULTY` in `src/game/playtest.ts`; set it to `false` once there are enough ratings.

## Improving it

1. Ask players to rate levels they have played (1–5 and a reason). Prefer levels where the effort and your own guess disagree.
2. Compare the export with the model: `npm run ratings -- <file>`.
3. Where they disagree, or a reason points at something the model ignores, change the rules or the constants in `MODEL` in `src/level/effort.ts` and compare again. Change one thing at a time, and prefer a rule a player named over a constant that happens to fit. If a plausible rule turns out not to help, add it to the list under "Where the model stands".
