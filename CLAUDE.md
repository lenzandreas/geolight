# Notes for Claude

## Making hard levels

- Follow `docs/LEVEL-DESIGN.md`. Its 13 points under "What makes a level hard" are the design ideas; the procedure and `npm run level -- check` are only the tools.
- `BAR: MET` from the check is necessary, not sufficient. A level can pass the check and still be a dull search. Before building, think: pick two to four of the 13 points on purpose and write the idea down in one sentence. While building, ask of every piece whether it carries the idea (a tempting route that almost works, a step without progress, one piece with two jobs, exact amounts, misdirection, a slanted beam).
- Prefer slanted (non-90°) solutions (point 13): beams at 15°, 30°, 60° or 75° are much harder to find than right angles. Let the right-angle version of the idea nearly work.
- Never work out light paths by hand: use `show --place` / `show --solve`. Never edit the tools or the tests to make a level pass.

## Repository basics

- Level files: `src/levels/<world>/<id>.json`, registered in `src/levels/worlds.json`. Format in `docs/LEVELS.md`.
- `npm test` must pass (it also checks world structure and star-map trails).
