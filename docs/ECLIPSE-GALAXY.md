# Eclipse: a galaxy with a day and a night

Prototype. The board rule is in the game, and the draft levels in `prototypes/eclipse/` can be played from the main menu. The galaxy is not on the star map yet. Open decisions are marked **(decide)**.

## The idea

Every board has a day and a night, each with its own lasers, rings and sensors. The player's pieces stay where they are in both. One layout has to solve both halves, and the player switches between them at any time (the buttons above the board, or N).

What each galaxy asks: Beams, where does the light go? Echo and Loop, what does the border do to it? Rooms, how do I plan a route? **Eclipse: what else does this piece do?**

### Why it is fun

- **The trap builds itself.** Either half alone is easy and has many answers. The first one the player finds usually ruins the other half, in plain sight: the mark on the other button goes out or turns red.
- **Every piece has two jobs.** A mirror has a second side, a splitter also lets light through, and a filter stops one half's light and ignores the other's. The twist is in the rule, with no new piece to learn.
- **Light can be pictured.** Mirrors, splitters and filters only, so the player thinks instead of sweeping angles.

### The points of `LEVEL-DESIGN.md` it uses

3 (one piece, two beams: here the rule itself), 5 (giving up a perfect day), 6 (a tempting route that fails), 7 (few solutions) and 8 (half-light rings, so that a splitter is enough and sometimes needed). Point 1, light nobody can picture, is left out on purpose, as in Rooms.

## Decisions so far

- **Difficulty**: planning, with light the player can picture.
- **Place in the game**: early to middle, opening from *Colours* (mirrors, splitters and filters known).
- **First step**: this prototype; more only if it is fun.

Chosen while building, easy to change:

- What belongs to the other half is drawn as a flat outline in that half's colour, with a sun or moon badge, because its cells are taken. Its light is a thin dotted line, with a button beside Day and Night to hide it.
- Only fixed things may have a phase, so the player's pieces are never "gone".
- Pieces turn in steps of 15°, as everywhere else.

## The prototypes

Layout counts are from `npm run level -- check --deep`; no level can be won with fewer pieces than par (proved by the exact search).

| # | Level | Twist | Trap | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Good Night | The night is solved from the start. A splitter turns the day's light and still lets the night's through. | The mirror fills the day ring completely and puts out the night. | 1 | 1 | 0 |
| 2 | Trading Places | The laser and a ring swap places at nightfall, so the same corner has to work in both directions. | Day needs only two pieces, a splitter and a mirror in the laser's row. By night one of the two rings stays dark, and the spare mirror cannot save it. | 3 | 2 | 5 |
| 3 | Graveyard Shift | Two splitters each serve both lasers. | Three pieces fill all three day rings. By night one ring of three stays dark, and the spare mirror cannot save it. | 4 | 1 found | 11 |
| 4 | Round the Clock | One splitter in the middle of the board joins two roads: yellow comes up from below by day, cyan down from above by night. The cyan filter turns yellow green and leaves cyan alone. | The splitter goes on the day laser's row, where it fills both day rings. By night the light leaves two cells below the ring, and all four pieces are used. | 4 | 4 or more (search not finished), those found are one idea in other columns | 24 |

None of them meets the bar of 80 tries. The effort model builds one solution move by move and gives a move credit when either half looks better; it does not know that a move good by day can be wrong by night, so it probably underrates this galaxy. Ratings and times from the prototypes are the first thing to collect (win card, then Settings → Playtest data).

## A way to find levels

Count the layouts of the day alone, the night alone and both together. A good Eclipse level has many, many and one to three.

That is not enough: see the first playtest. Levels 2 to 4 also pass a stricter test. Every natural answer to the day (right angles, fewest pieces) must be a **dead end**: with it left standing, the rest of the tray cannot win. In level 4 the same holds for the natural answers to the night. All three came from a random search that kept only such boards.

## First playtest

Good Night, Changing Shifts and Night Vision (the last two since replaced) were solved in 18, 26 and 42 seconds, without hints, all with 3 stars. Fun, but far too easy, and the first solution for one half usually solved the other as well. The many day-only layouts that had been counted were mostly odd, slanted ones no player tries first. It was also hard to tell which part belonged to which half.

## World plan (proposal)

```
   Dusk (from Colours)
   /              \
Tides          Moonlight
   \              /
      Totality
```

1. **Dusk**: mirrors, splitters, filters. One layout, two lights.
2. **Tides**: gates and solar cells. A door that is open only by day; light spent on a key in one half only.
3. **Moonlight**: moonlight is sunlight reflected, so the night is weak and polarized. Brings in the polarizer: nearly clear for one half, dark for the other.
4. **Totality**: rings without a phase, to be filled by day and by night from different sides, on larger boards.

## Questions for the playtest

- Does the other half's light help, or distract? **(decide)** whether it is on from the start.
- Are the two halves told apart at a glance now?
- Does the first answer for the day now fail at night, and is that a surprise?
- Does Round the Clock feel like planning, or like fitting pieces?
