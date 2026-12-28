# Notes for Claude

## What to read when

Read only what the task needs:

- Code: `docs/ARCHITECTURE.md`, then the header of the file you change.
- A level or world: `docs/LEVELS.md` (format and rules), `docs/LEVEL-DESIGN.md` (procedure) and its galaxy in `docs/GALAXIES.md`.
- An existing level's idea: `grep '<level id>' docs/TWISTS.md`. Don't read that file whole.
- The effort number: `docs/DIFFICULTY.md`. Commands and dev switches: `docs/DEVELOPMENT.md`.

## Basics

- `npm test` and `npm run typecheck` must pass; after changes to `ui/` or `render/` also `npm run test:ui`.
- Laser levels go in Beams, bulb and sunlight levels in Glow, mirrored-edge boards in Echo, wrapped-edge boards in Loop, large houses in Rooms, day/night boards in Eclipse.
- Keep docs and comments short: how it is and why, not how it came to be. No numbers a command can print. One place per fact.

## Making hard levels

- Follow `docs/LEVEL-DESIGN.md`. Its 12 points under "What makes a level hard" are the design ideas; the procedure and `npm run level -- check` are only the tools.
- Before building, pick two to four of the 12 points, at least one of the first three (Rooms and Eclipse: see `docs/GALAXIES.md`), and write down the idea in one sentence, the twist (what a piece turns out to be for) and the trap (the obvious first try, which fails visibly and by a little). Ask of every piece whether it carries the idea.
- Keep it fair: nothing may hinge on a difference the player can't see.
- `BAR: MET` is necessary, not sufficient: a level can pass and still be a dull search. `check` agrees only roughly with players; its blind spots are in `docs/DIFFICULTY.md`.
- Keep the board open; close extra solutions with exact amounts, strict colours or sensors, not walls.
- Never work out light paths by hand: use `show --place` / `show --solve`. Never edit the tools or the tests to make a level pass.
