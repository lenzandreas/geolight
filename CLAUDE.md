# Notes for Claude

## Making hard levels

- Follow `docs/LEVEL-DESIGN.md`. Its 12 points under "What makes a level hard" are the design ideas; the procedure and `npm run level -- check` are only the tools.
- Every level needs a twist and a trap (`docs/LEVEL-DESIGN.md`, "Fun and surprise"): write both down before building. The twist changes what a piece is for; the trap is the obvious first try, and it must fail visibly and by a little. Keep it fair: nothing may hinge on a difference the player can't see.
- `BAR: MET` is necessary, not sufficient: a level can pass and still be a dull search. Before building, pick two to four of the 12 points on purpose, at least one of the first three, and write the idea down in one sentence. While building, ask of every piece whether it carries the idea.
- `check` agrees only roughly with players (`docs/DIFFICULTY.md`). It knows amounts and glass sums only roughly, misses light crossing a wrapped seam, what a day/night player has to remember and wins from turning pre-placed pieces alone, and it overrates colour mirrors and two beams on one piece. Keep the board open; close extra solutions with exact amounts, strict colours or sensors, not walls.
- Never work out light paths by hand: use `show --place` / `show --solve`. Never edit the tools or the tests to make a level pass.

## Repository basics

- Levels: `src/levels/<world>/<id>.json`, registered in `src/levels/worlds.json`; format and rules in `docs/LEVELS.md`. Laser levels go in Beams, bulb and sunlight levels in Glow, mirrored-edge boards in Echo, wrapped-edge boards in Loop.
- `npm test` must pass.
