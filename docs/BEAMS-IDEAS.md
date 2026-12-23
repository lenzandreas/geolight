# Beams: levels built around one idea

These levels replaced easier ones in the Beams galaxy. Each starts from a setup that looks impossible, or at least a piece short. The table holds each level's twist and trap (`docs/LEVEL-DESIGN.md`, "Fun and surprise"), so that later changes keep them.

With `--deep`, every level has a single winning layout except Straight Ahead (two), and none can be won with fewer pieces. Only the search for Two Panes, Three Openings ran out of time; it had found one layout. Effort is the count of tries from `npm run level -- check`; the bar is 80, and only All Three at Once reaches it. The rest were kept for their idea, on purpose.

| World | Level | Replaces | Twist | Trap | Effort |
| --- | --- | --- | --- | --- | --- |
| Forks | One for Three | Twin Forks | One splitter fills three rings: one of its halves is led back into it and split again. | Fill the ½ ring and one other; no piece seems left for the third. | 20 |
| Shares | Three to One | Quarter Shares | ¾ from a splitter: the half that went away comes back and leaves half of itself on the same side. | One clean split: the big ring gets ½ instead of ¾. (A second splitter in the box would get round the idea with one piece more, so there is none.) | 11 |
| Shares | All of It | Colour Accounts | A bolted splitter gives everything to one ring when both halves meet in it again. | Turn one half round: the ring stays at ½. | 30 |
| Through the Glass | Two Panes, Three Openings | Split Decision | A pane before the fork moves all three arms; the second pane adds to it for the two far openings, which no single pane reaches. | A pane in the near arm: that ring is full, and the last pane is not enough for the far ones. | 36 |
| Through the Glass | Two Beams, One Keyhole | Shared Shift | Both beams pass one opening on different slants, and glass nudges the one that misses. | A mirror for each beam: red gets through, blue hits the wall beside the opening. | 39 |
| Mirage | Head-On | Heat Shield | One hot plate bends two beams that run at each other, and one mirror serves both sides. | Aim for one ring; the other beam then misses its own. | 74 |
| Colours | Window or Wall | Shared Fork | The same pane is a window for one beam and a wall for the one that crosses it. | Pick the panes for the rings only: the eye is still lit. | 28 |
| Colours | Yellow Without Yellow | Split Colours | Red and green light meet in the ring, each from its own beam, and every pane stands on a crossing where it also colours a second beam. | Red and green glass in one beam: black. Or the right two panes the wrong way round: the yellow ring is full and the others are spoiled. | 41 |
| Colour Mirrors | All the Red | Blue Key | Two red mirrors take the red out of both arms and send it to one ring. | One red mirror: the red ring gets exactly half. | 49 |
| Colour Mirrors | Red Takes a Lap | Colour Trade | The thrown-out red goes round and rejoins the beam at the mirror that threw it out. | Send the red straight to the ring: it can't get in from the side. | 22 |
| Polarity | In Step | Bounce Back | Every bounce flips the swing, so a disc before the fork and one more bounce make both arms agree. | The one disc in one arm: the other ring gets light without a swing. | 16 |
| Polarity | Crossed, Not Closed | Key Light | A third bounce flips the swing, and the crossed disc lets everything through. | Lead the light to the disc with the two bolted mirrors, or add the third disc: dark, or too little. | 37 |
| Event Horizon | Swapped Seats | Chain Reaction | Two holes on top of each other cross two beams. | One hole: exactly one beam changes seats, the other goes astray. | 38 |
| Event Horizon | Meet Me There | Slingshot | One hole pulls two parallel beams together, and one mirror sends both to the ring. | A mirror for one beam: the ring is half full and the other beam has no way to it. | 60 |
| Event Horizon | Behind the Dark | Close Shave | The hole is the filter: it throws green out of the way, while red and blue swing round it and meet behind it. | Aim the rainbow at the ring: green comes along. | 74 |
| Stained Glass | Two Panes, Four Jobs | Glass Lock | The blue pane colours one beam and stops the one that crosses it; the glass moves two beams. | The magenta pane: the eye stays lit. | 17 |
| Stained Glass | Night Watch | Night Watch | As above, with a third pane, and a colour that has to suit two beams. | Shut the eye first and spoil a ring with the same pane. | 24 |
| Stained Glass | Two for One | Two for One | Three panes, six jobs: one stands in two beams for its colour, two for their shift. | One pane per opening: a pane short. | 61 |
| Stained Glass | Four Beams, Three Panes | Eclipse | Every pane stands on a crossing and works for both beams. | Colour each beam on its own: a pane short. | 66 |
| Curved Space | Straight Ahead | Odd Angle | Both rings lie straight ahead, but a bolted hole pulls both beams off. A second hole and warm air hold them straight. | Either piece alone: both beams end up in the same ring. | 57 |
| Spectrometer | All Three at Once | Far Apart | One lens catches all three colours and sorts them to three rings. | Bend one colour after another: there is only one lens. | 88 |

## The Wrong Tools

World `wrongtools`, after **Shimmer**, with the colour mirror as its extra piece. Its idea in one sentence: the piece you obviously need is never in the box, so another one has to do its job (point 11, with 3 and 6). It is meant to be solved by thinking: light runs along rows, columns and clear angles, and apart from two eyes in All White nothing is there only to close other solutions. No level has a wall.

What the pieces can do that nobody expects of them (all of it follows from the ordinary optics, none of it is special to these levels):

- **A prism turns white light without a rainbow.** Light that is reflected inside it leaves with all its colours together: at 15° or 105° it turns a level beam by exactly 90°, about 0.39 cells beside the middle of the prism.
- **A prism with its tip in the beam is a fork.** At 0° a beam through the middle leaves as two halves, 60° up and 60° down, still white. Shift the beam a little before it and all of it goes to one side.
- **A glass block is a mirror near its edge.** Light that enters beside a corner is reflected inside. A slanted beam meets some cells far enough from the middle.
- **A reflection turns a shift over.** Glass on a crossing moves both beams; after an odd number of mirrors one of them is off to the other side.

| # | Level | Twist | Trap | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Cold Shoulder | The hot plate is a shade: it stands where two beams cross, stops both and bends a third. | One cell further left: the ring is full and one eye is shut, the other stays awake. | 1 | 1 | 12 |
| 2 | Swapped Labels | The polarizer takes out a colour, the blue pane takes out a swing. | The polarizer for the ring with the swing: only a blue pane is left for the red ring. | 3 | 1 | 2 |
| 3 | Odd Shares | A colour mirror is a splitter that knows thirds. | The colour mirror in the other arm: the ring for a third stops at 78 %, one for a quarter at 69 %. | 3 | 1 | 2 |
| 4 | Round the Corner in White | The prism is a mirror for white light. | The prism alone: the white beam goes round the corner and passes just beside the ring. The pane has to nudge it first. | 1 | 1 | 32 |
| 5 | Switching Points | A pane of glass is a railway switch for a prism, and on the crossing it sets two. | The pane right in front of one prism: that ring is full, the other stays at 56 %. | 1 | 2 | 35 |
| 6 | Turned Away | One pane is a mirror for two beams at once. | The pane in the right cell but square to the board: each beam bounces into the other one's laser, which shows that glass can reflect. | 1 | 1 | 28 |
| 7 | All White | Three prisms are a splitter and two mirrors. | Turning the first prism so that it bends the beam: a rainbow, and no ring wants one colour. | 3 | 2 | 92 |
| 8 | Sorted by Clear Glass | Clear glass sorts colours: it shifts red and blue the same way, but blue still has three mirrors to go. | The pane in front of the prism: both colours go up. In one beam only: one colour is sorted, the other still goes both ways. | 1 | 2 | 31 |
| ☾ | No Shade in the Box (shadow) | Two panes of different colours in a row are a shade, and each pane colours a point on both screens. | — | 3 | 1 | 10 |

All White meets the bar of 80 tries (with `check --deep`). The others don't, on purpose: the model counts moves, and here the difficulty is to think of the move at all. It also misses amounts (Odd Shares). Where two layouts win, they are the same idea with the pane turned by 15° or 30°, except in All White, whose second one starts a cell further right. For the shadow level `check` runs out of time; the single layout follows from the two pictures: each dark point needs two panes of different colours in its line, and with three panes they have to share one.
