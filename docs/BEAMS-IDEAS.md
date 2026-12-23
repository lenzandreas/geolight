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
