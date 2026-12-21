# Eclipse: a galaxy with a day and a night

Prototype. The board rule is in the game, and the draft levels in `prototypes/eclipse/` can be played from the main menu. The galaxy is not on the star map yet. Open decisions are marked **(decide)**.

## The idea

Every board has a day and a night. Lasers, mirrors, rings and sensors can belong to one of them or to both. The player's pieces stay where they are in both. One layout has to solve both halves, and the player switches between them at any time (the buttons above the board, or N).

What each galaxy asks: Beams, where does the light go? Echo and Loop, what does the border do to it? Rooms, how do I plan a route? **Eclipse: what else does this piece do?**

### Why it is fun

- **The trap builds itself.** Either half alone is easy and has many answers. The first one the player finds usually ruins the other half, in plain sight: the mark on the other button goes out or turns red.
- **Every piece has two jobs.** A mirror has a second side, a splitter also lets light through, and a filter stops one half's light and ignores the other's. The twist is in the rule, with no new piece to learn.
- **Light can be pictured.** Mirrors, splitters and filters only, so the player thinks instead of sweeping angles.

### The points of `LEVEL-DESIGN.md` it uses

3 (one piece, two beams: here the rule itself, a mirror used from both sides), 5 (giving up a perfect day), 6 (a tempting route that fails), 7 (few solutions) and 8 (half-light rings, so that a splitter is enough and sometimes needed). Point 1, light nobody can picture, is left out on purpose, as in Rooms.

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
| 1 | Points | The night's own mirror is a railway switch: lead the beam through its cell and it goes straight on by day and turns off by night. | One mirror fills the day ring. The same light runs on at night, and the night ring stays dark. | 2 | 1 | 1 |
| 2 | Both Ways Round | A loop round the night mirror makes it harmless: the light runs round one way by day and the other way by night, and comes out at the same place. | Two mirrors over the top of the board fill the ring by day. By night the light turns off to the right before it gets there. | 3 | 31, mostly loops of other sizes and slants | 12 |
| 3 | Half Way Round | A splitter as one corner of the loop gives the other half of the light to a third ring, a different one by day and by night. | A splitter and a mirror fill both day rings. By night nothing gets there. | 3 | 4, one idea in four columns | 18 |
| 4 | Short Cut | A loop does not need four corners. | The square loop of level 2, and there are only two mirrors. | 2 | 3, all triangles | 18 |

None of them meets the bar of 80 tries. The effort model builds one solution move by move and gives a move credit when either half looks better; it does not know that a move good by day can be wrong by night, so it probably underrates this galaxy. Ratings and times from the prototypes are the first thing to collect (win card, then Settings → Playtest data).

## What makes an Eclipse level

**One laser for both halves, and something fixed that is there in only one of them.** All of the player's pieces stand in both halves, so a beam that never meets that thing lights the same places by day and by night. An answer that ignores it cannot win, whatever it looks like. The player has to find out what the thing is good for, or how to make it harmless.

Think of the idea first, draw the light by hand, and use the tools only to check it and to find shortcuts. Two lessons from doing so:

- Put the night's mirror right in front of the laser. With a free cell between them the beam can be turned off before it, and both halves become the same.
- Leave out a level whose natural day answer is most of the solution. A fifth draft (a mirror for the day and one for the night) was dropped for that.

## Playtests

1. Good Night, Changing Shifts and Night Vision were solved in 18, 26 and 42 seconds, without hints, all with 3 stars. Fun, but far too easy; the first solution for one half usually solved the other as well, and it was hard to tell which part belonged to which half.
2. Trading Places, Graveyard Shift and Round the Clock came from a random search for boards whose natural day answers are dead ends. "Pretty much the same problem." Each half had its own laser, so a level was two small puzzles on one board, and doing one after the other was enough. No search over such boards could mend that.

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
- Is finding the loop a surprise? Is Short Cut a new idea after it, or a chore of angles?
