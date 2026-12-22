# Development

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # all tests, including that every level is solvable
npm run test:ui    # the play screen in a real browser (first run: npx playwright install chromium)
npm run build      # static site in dist/ (works from any web server or sub-path)
npm run preview    # serve the production build
```

In the dev server, `?unlock` opens the whole star map, `?solve` applies a level's solution, `#/level/<id>` opens any level and `#/daily/YYYY-MM-DD` any day's puzzle.

## Deployment

`.github/workflows/ci.yml` runs the typecheck, the tests, a build and the browser tests on every push and pull request, and deploys `main` to GitHub Pages. One-time setup: on GitHub, **Settings → Pages → Build and deployment → Source: GitHub Actions**. The game is then served at `https://<owner>.github.io/<repo>/`.

## Where things are

```
src/core/       optics engine (no DOM)
src/level/      level format, solver, level-design tools, difficulty model
src/levels/     the levels: one folder per world; worlds.json is the world tree
src/game/       session (placing, undo, hints), saved progress, playtest data
src/render/     Canvas 2D drawing
src/ui/         screens and input
src/audio/      sound effects and the notes rings hold
src/notebook/   notebook pages: one per piece (pages.ts), one per galaxy (galaxyPages.ts)
src/i18n/       English and German strings
src/platform/   storage and service worker
tests/          unit tests; tests/ui/ drives the play screen in a browser
```

- [ARCHITECTURE.md](ARCHITECTURE.md): design, extension points, roadmap
- [LEVELS.md](LEVELS.md): the level file format
- [LEVEL-DESIGN.md](LEVEL-DESIGN.md): designing hard levels with `npm run level`
- [DIFFICULTY.md](DIFFICULTY.md): how difficulty is estimated, and collecting player ratings
