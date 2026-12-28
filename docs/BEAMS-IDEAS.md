# Beams: levels built around one idea

These levels replaced easier ones in the Beams galaxy. Each starts from a setup that looks impossible, or at least a piece short. The table holds each level's twist and trap (`docs/LEVEL-DESIGN.md`, "Fun and surprise"), so that later changes keep them.

With `--deep`, every level has a single winning layout except Straight Ahead (two), and none can be won with fewer pieces. Only the search for Two Panes, Three Openings ran out of time; it had found one layout. Effort is the count of tries from `npm run level -- check`; the bar is 120, and none of them reaches it. They were kept for their idea, on purpose.

| World | Level | Replaces | Twist | Trap | Effort |
| --- | --- | --- | --- | --- | --- |
| Forks | One for Three | Twin Forks | One splitter fills three rings: one of its halves is led back into it and split again. | Fill the ½ ring and one other; no piece seems left for the third. | 37 |
| Shares | Three to One | Quarter Shares | ¾ from a splitter: the half that went away comes back and leaves half of itself on the same side. | One clean split: the big ring gets ½ instead of ¾. (A second splitter in the box would get round the idea with one piece more, so there is none.) | 32 |
| Shares | All of It | Colour Accounts | A bolted splitter gives everything to one ring when both halves meet in it again. | Turn one half round: the ring stays at ½. | 63 |
| Through the Glass | Two Panes, Three Openings | Split Decision | A pane before the fork moves all three arms; the second pane adds to it for the two far openings, which no single pane reaches. | A pane in the near arm: that ring is full, and the last pane is not enough for the far ones. | 98 |
| Through the Glass | Two Beams, One Keyhole | Shared Shift | Both beams pass one opening on different slants, and glass nudges the one that misses. | A mirror for each beam: red gets through, blue hits the wall beside the opening. | 40 |
| Mirage | Head-On | Heat Shield | One hot plate bends two beams that run at each other, and one mirror serves both sides. | Aim for one ring; the other beam then misses its own. | 67 |
| Colours | Window or Wall | Shared Fork | The same pane is a window for one beam and a wall for the one that crosses it. | Pick the panes for the rings only: the eye is still lit. | 2 |
| Colours | Yellow Without Yellow | Split Colours | Red and green light meet in the ring, each from its own beam, and every pane stands on a crossing where it also colours a second beam. | Red and green glass in one beam: black. Or the right two panes the wrong way round: the yellow ring is full and the others are spoiled. | 11 |
| Colour Mirrors | All the Red | Blue Key | Two red mirrors take the red out of both arms and send it to one ring. | One red mirror: the red ring gets exactly half. | 10 |
| Colour Mirrors | Red Takes a Lap | Colour Trade | The thrown-out red goes round and rejoins the beam at the mirror that threw it out. | Send the red straight to the ring: it can't get in from the side. | 41 |
| Polarity | In Step | Bounce Back | Every bounce flips the swing, so a disc before the fork and one more bounce make both arms agree. | The one disc in one arm: the other ring gets light without a swing. | 25 |
| Polarity | Crossed, Not Closed | Key Light | A third bounce flips the swing, and the crossed disc lets everything through. | Lead the light to the disc with the two bolted mirrors, or add the third disc: dark, or too little. | 166 |
| Event Horizon | Swapped Seats | Chain Reaction | Two holes on top of each other cross two beams. | One hole: exactly one beam changes seats, the other goes astray. | 41 |
| Event Horizon | Meet Me There | Slingshot | One hole pulls two parallel beams together, and one mirror sends both to the ring. | A mirror for one beam: the ring is half full and the other beam has no way to it. | 72 |
| Event Horizon | Behind the Dark | Close Shave | The hole is the filter: it throws green out of the way, while red and blue swing round it and meet behind it. | Aim the rainbow at the ring: green comes along. | 88 |
| Stained Glass | Two Panes, Four Jobs | Glass Lock | The blue pane colours one beam and stops the one that crosses it; the glass moves two beams. | The magenta pane: the eye stays lit. | 15 |
| Stained Glass | Night Watch | Night Watch | As above, with a third pane, and a colour that has to suit two beams. | Shut the eye first and spoil a ring with the same pane. | 39 |
| Stained Glass | Two for One | Two for One | Three panes, six jobs: one stands in two beams for its colour, two for their shift. | One pane per opening: a pane short. | 92 |
| Stained Glass | Four Beams, Three Panes | Eclipse | Every pane stands on a crossing and works for both beams. | Colour each beam on its own: a pane short. | 62 |
| Curved Space | Straight Ahead | Odd Angle | Both rings lie straight ahead, but a bolted hole pulls both beams off. A second hole and warm air hold them straight. | Either piece alone: both beams end up in the same ring. | 46 |
| Spectrometer | All Three at Once | Far Apart | One lens catches all three colours and sorts them to three rings. | Bend one colour after another: there is only one lens. | 105 |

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
| 2 | Swapped Labels | The polarizer takes out a colour, the blue pane takes out a swing. | The polarizer for the ring with the swing: only a blue pane is left for the red ring. | 3 | 1 | 3 |
| 3 | Odd Shares | A colour mirror is a splitter that knows thirds. | The colour mirror in the other arm: the ring for a third stops at 78 %, one for a quarter at 69 %. | 3 | 1 | 1 |
| 4 | Round the Corner in White | The prism is a mirror for white light. | The prism alone: the white beam goes round the corner and passes just beside the ring. The pane has to nudge it first. | 1 | 1 | 38 |
| 5 | Switching Points | A pane of glass is a railway switch for a prism, and on the crossing it sets two. | The pane right in front of one prism: that ring is full, the other stays at 56 %. | 1 | 2 | 50 |
| 6 | Turned Away | One pane is a mirror for two beams at once. | The pane in the right cell but square to the board: each beam bounces into the other one's laser, which shows that glass can reflect. | 1 | 1 | 59 |
| 7 | All White | Three prisms are a splitter and two mirrors. | Turning the first prism so that it bends the beam: a rainbow, and no ring wants one colour. | 3 | 2 | 94 |
| 8 | Sorted by Clear Glass | Clear glass sorts colours: it shifts red and blue the same way, but blue still has three mirrors to go. | The pane in front of the prism: both colours go up. In one beam only: one colour is sorted, the other still goes both ways. | 1 | 2 | 33 |
| ☾ | No Shade in the Box (shadow) | Two panes of different colours in a row are a shade, and each pane colours a point on both screens. | — | 3 | 1 | 10 |

None of them meets the bar of 120 tries (All White comes closest), on purpose: the model counts moves, and here the difficulty is to think of the move at all. Where two layouts win, they are the same idea with the pane turned by 15° or 30°, except in All White, whose second one starts a cell further right. For the shadow level `check` runs out of time; the single layout follows from the two pictures: each dark point needs two panes of different colours in its line, and with three panes they have to share one.

## Sorting Office

World `sorting`, after **The Wrong Tools** and **Crystals**: it is the first to put the colour mirror and the polarizing cube on one board. Its idea in one sentence: a colour mirror is a door for one colour, a cube a door for one swing, and the same light can be sorted either way (points 2 and 3, in most levels with 6: two or three beams on one piece). Every level uses both pieces. No level has a wall.

What the two can do together:

- **Either one joins two beams on one path without loss**, as long as they differ in colour (colour mirror) or in swing (cube). What was joined by swing can still be parted by colour later, and the other way round.
- **Lying flat they send light back.** A colour mirror square to the beam returns its colour the way it came, a cube square to the beam returns one swing. A splitter on the way back turns that light into something useful.
- **Both work on both faces**, so one piece can sort two beams that meet it from opposite sides.

| # | Level | Twist | Trap | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Two Clerks | At the left crossing both pieces do the same job, at the right one only the cube does all of it. | The cube on the left: the yellow ring stops at 79 %. | 2 | 1 | 18 |
| 2 | Front and Back | One colour mirror serves two lasers, one on each face. | Without the green mirror the gate opens and the blue ring is full, but green has come along. | 3 | 2 | 5 |
| 3 | Delivery Refused | The cube lies flat, and the half it sends back fills the top ring. The colour mirror behind it must not lie flat. | Both flat: the top ring is full, but has green in it. Or the colour mirror left out: the last ring is full and has green in it. | 3 | 1 | 2 |
| 4 | Return Post | A flat colour mirror is a window in front and a wall behind: green comes in through it, and red from the other side turns round at it. | Without it the lower ring is full, but white: red and blue came along with the green. | 3 | 1 | 7 |
| 5 | Opposite Ways | Blue and green run round the same loop in opposite directions and share its one cube. | The cube turned the other way: both small rings are full, each with the other colour in it as well. | 4 | 2 | 7 |
| 6 | One Envelope | The cube puts two beams on one path, the splitter copies both at once, and the colour mirror still takes them apart. | The splitter on the crossing: the two cyan rings are full, and the other two get what they must not have. | 3 | 1 | 40 |
| 7 | Misdelivered | The red has to go, but every other ring stands where it is likely to be thrown. | The colour mirror at 45°, 30° or square to the beam: each time all four rings are full and a different one is spoiled. | 3 | 1 | 140 |
| 8 | No Rainbow Today | The prism halves the white beam without a rainbow, and the cube under it throws one half back up. | The prism at 15°: two rings are full, the one for half the beam stops at 70 %. | 2 | 1 | 165 |
| 9 | Tradesmen’s Entrance | The colour mirror sends red into the grating from behind, and the cube sorts white on one face and red on the other. | The cube at 60° does the same for red as at 150°, but throws white onto the red ring: all four rings full, one spoiled. | 2 | 1 | 228 |
| ☾ | Bundled (shadow) | Two dimmed rows join in the cube and make one bright point; the blue that is thrown out takes over the row they left. | Mirror and cube alone: the ceiling is right, but only one of the three points on the wall is. | 3 | 1 | 21 |

The last three meet the bar of 120 tries. The first six stay below it on purpose: pieces turn in steps of 45° there and light runs along rows and columns, so they can be solved by thinking. The boards were found with a search over random ones that asked for the twist first (light meeting a piece twice, a flat piece, two beams on one piece) and a single layout second. Finer steps were tried for them; they let in more solutions and added no thought. The second layout of Front and Back puts the green mirror flat in front of the gate instead of below the other one; that of Opposite Ways swaps the cube and the colour mirror. For the shadow level `check` runs out of time on the sunlight; with one laser per row in its place, which gives the same picture, the exact search covers everything and finds one layout.
