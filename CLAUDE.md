# Notes for Claude

## Making hard levels

- Follow `docs/LEVEL-DESIGN.md`. Its 12 points under "What makes a level hard" are the design ideas; the procedure and `npm run level -- check` are only the tools.
- `BAR: MET` from the check is necessary, not sufficient. A level can pass the check and still be a dull search. Before building, think: pick two to four of the 12 points on purpose, at least one of the first three, and write the idea down in one sentence. While building, ask of every piece whether it carries the idea (light the player can't picture, a colour change, one piece that two beams meet, a step that looks like a step back, a tempting route that almost works).
- What players found hard (`docs/DIFFICULTY.md`): light they can't picture (gratings, prisms, lenses in a laser beam, black holes), colour changes, two beams on one piece, and open boards. Slanted mirrors alone are easy to picture, and walls or niches that outline the path make a level easy. Keep the board open; close extra solutions with exact amounts, strict colours or sensors.
- Never work out light paths by hand: use `show --place` / `show --solve`. Never edit the tools or the tests to make a level pass.

## Repository basics

- Level files: `src/levels/<world>/<id>.json`, registered in `src/levels/worlds.json`. Format in `docs/LEVELS.md`.
- `npm test` must pass (it also checks world structure and star-map trails).
