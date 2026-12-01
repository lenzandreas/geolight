# Geolight

A calm, glowing 2D puzzle game about light. Place and rotate mirrors, lenses, prisms and filters to guide beams from lasers, light bulbs and sunlight into their targets. Avoid the sensors.

- **136 levels in 17 worlds on a star map, plus 17 optional shadow levels.** Each world is a constellation, and all but four introduce exactly one new piece: mirror, beam splitter, lens, concave mirror, diverging lens, glass block, colour filter, colour mirror, prism, polarizer, black hole, diffraction grating and hot plate. The worlds form a tree, laid out as a 2D sky you pan around, with trails winding from each world to the next (they are routed so they never pass over another world) across a painted sky of nebulae and stars. A world opens once 4 levels of each parent are solved, and two levels are open at a time inside a world, so being stuck never blocks you completely. Two worlds need several parents at once and combine their pieces: *Polarity* (polarizers, including the famous three-polarizer paradox) and *Event Horizon* (black holes that bend light along curved paths, with gravitational lensing, Einstein rings and twin holes whose pulls cancel). *Mirage* follows the glass blocks with hot plates: the warm air in front of a plate curves passing light away from it by exactly 15°, the small step between a mirror's big ones, and a second plate on the other side turns it back. *Stained Glass* adds no new piece: it opens after *Through the Glass* and *Colours* and combines glass blocks and colour filters in hard levels (one filter where two paths cross, a lock of blocks you can only turn, a filter and a block sharing the only two cells where two beams cross, a stray half of the light put out by two filters that share no colour). *Colour Mirrors* follows the colour filters with dichroic mirrors, which reflect one colour and let the rest pass without losing any light: they sort white light into its colours and, run backwards, stack a red, a green and a blue laser into one white beam the way a projector does. *Spectra* follows the prisms with diffraction gratings, which split one beam into three and bend red the most, the reverse of a prism. The final world, *Kaleidoscope*, adds nothing new: it opens after *Polarity* and *Spectra* and combines polarizers and gratings in hard levels (fold a rainbow back into white with a second grating, a quarter turn of red in three small steps, spread two colours apart with a diverging lens). *Curved Space* is the toughest world and adds nothing new either: it opens after *Mirage* and *Event Horizon* and makes light curve in both ways at once, warm air pushing it away and black holes pulling it in (black holes paired to pull twice as hard, a beam tilted by 15° that no mirror can ever straighten, a beam bent before it ever reaches a prism, two colours pried apart because the one passing closer bends more, a guard beam swallowed by a black hole kept far enough from the other beam). Every level there has exactly one winning layout. *Shimmer* adds nothing new either: it opens after *Mirage* and *Polarity* and combines hot plates and polarizers in extremely hard levels where the light runs slanted (one disc that turns two crossing beams, a three-step turn laid along a bent beam, a beam stood up straight by two plates and turned in two small steps, a mirror at 60°, an off-centre keyhole that only warm air can thread). Every level there has exactly one winning layout too.
- **Daily puzzle:** a new level every day, generated from the date (the same for everyone), gentle on Mondays and trickier at the weekend, with a streak counter.
- **Sources:** laser (a sharp beam), light bulb (diffuse light that has to be gathered), sunlight (a wide parallel band), all in any colour.
- **Pieces:** mirror, beam splitter, converging and diverging lens, concave mirror, prism (splits white light into colours), colour filter, colour mirror (reflects one colour, lets the others pass), glass block, polarizer, black hole (bends passing light, swallows what comes too close), diffraction grating (one beam in, three out: straight on, plus a rainbow to each side), hot plate (warm air that bends light smoothly), shade.
- **Targets:** screens that show a silhouette to cast (shadow levels), rings that need enough light (of one colour, a mix such as yellow = red + green, or one polarization) and sensor eyes that must stay dark. When rings need different amounts, the band of each ring is as thick as its need, like a tank.
- **Obstacles:** walls, slits with narrow, sometimes off-centre openings, and gates that open while their solar cell gets enough light.
- **Shadow levels:** every world has one optional level where the goal is a picture on a screen: a row of squares, some of which need light (white or one exact colour) while the dashed ones must stay in shadow. Mirrors, shades, filters, lenses, polarizers and even a black hole are used to sculpt a flood of light instead of steering one beam. A shadow level opens after 4 levels of its world, earns a moon instead of stars and never affects what unlocks.
- **Light as music:** every ring holds a soft note while it is lit, so a solved level is a chord. Colour sets the pitch (red lowest, blue highest, as with light itself) and the light received sets the loudness. The notes fade after 45 seconds without a change, and a setting turns them off.
- **Notebook:** one page per piece on the real physics behind it (the law in one line, a short text, where it shows up outside the game), with a drawing traced by the game's own optics engine. A page appears when the world of its piece opens; unread pages show a glowing dot on the star map.
- Works with mouse, touch and keyboard, in English and German. It plays offline once installed (PWA) and idles at zero CPU when nothing moves.

## Play / develop

```bash
npm install
npm run dev        # http://localhost:5173  (dev-only extras: ?solve applies a level's solution; ?unlock opens the whole star map; #/level/<id> opens any level; #/daily/YYYY-MM-DD any day's puzzle)
npm test           # optics, session, progress, notebook, world-structure and level-pack tests (every level is checked to be solvable)
npm run report     # level report: how many perfect solutions each level has, and whether any beats par (slow)
npm run level -- check <id|file.json>   # is this level sound, how hard is it, what should change
npm run level -- show <id|file.json>    # the board and its light as text (--solve, --place type@x,y@angle)
npm run build      # static site in dist/ (open from any web server or sub-path)
npm run preview    # serve the production build
```

### Continuous integration & deployment

`.github/workflows/ci.yml` runs the typecheck, the tests and a production build on every push and pull request. Pushes to `main` that pass are deployed to **GitHub Pages**.

One-time setup: in the repository on GitHub, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The game will then be served at `https://<owner>.github.io/<repo>/`.

### Controls

| Action | Mouse | Touch | Keyboard |
| --- | --- | --- | --- |
| Place a piece | drag from the tray | drag from the tray | focus a tray item, Enter |
| Move | drag | drag | arrow keys |
| Rotate | click a selected piece, scroll wheel, right click, or drag the round handle | tap a selected piece, or drag the handle | Q / E |
| Return to the tray | drag onto the tray | drag onto the tray | Delete |
| Undo / redo | buttons | buttons | Ctrl+Z / Ctrl+Shift+Z |
| Hint (first the level's tip, then where pieces go) | 💡 button | 💡 button | H |

## Project layout

```
src/
  core/        headless optics engine: math, tracer, interactions, entity types, rules
  level/       level schema, validation, solver, level-design tools
  levels/      the level pack: one folder per world, worlds.json defines the world tree
  game/        session (placement, undo, hints) and saved progress
  render/      Canvas 2D renderer, per-type drawers, theme, view transform
  ui/          screens (menu, star map, world view, notebook, game, settings) and input
  audio/       procedural Web Audio sound effects and the notes rings hold
  i18n/        string tables (en, de)
  notebook/    notebook pages: texts and the scene each drawing is traced from
  platform/    storage adapter and service worker template
tests/         Vitest suites
docs/          architecture and level-design notes
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, extension points and roadmap, [docs/LEVELS.md](docs/LEVELS.md) for the level format, and [docs/LEVEL-DESIGN.md](docs/LEVEL-DESIGN.md) for a step-by-step way to design hard levels that also works for small language models.
