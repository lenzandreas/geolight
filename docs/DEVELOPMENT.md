# Development

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm test           # all tests, including that every level is solvable
npm run test:ui    # the screens in a real browser (first run: npx playwright install chromium)
npm run build      # static site in dist/ (works from any web server or sub-path)
npm run preview    # serve the production build
```

In the dev server, `?unlock` opens the whole star map, `?solve` applies a level's solution, `#/level/<id>` opens any level and `#/daily/YYYY-MM-DD` any day's puzzle.

**Deployment:** `.github/workflows/ci.yml` checks every push and deploys `main` to GitHub Pages at `https://<owner>.github.io/<repo>/`. One-time setup on GitHub: **Settings → Pages → Source: GitHub Actions**.

**More:** [ARCHITECTURE.md](ARCHITECTURE.md) (structure, extension points), [LEVELS.md](LEVELS.md) (level and world files), [LEVEL-DESIGN.md](LEVEL-DESIGN.md) (designing levels), [GALAXIES.md](GALAXIES.md) (what each galaxy is about), [DIFFICULTY.md](DIFFICULTY.md) (the difficulty model), [TWISTS.md](TWISTS.md) (each level's idea).
