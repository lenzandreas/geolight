# Sunbow: white light taken apart

Sunbow (`src/levels/sunbow/`) joins sunlight with the pieces that sort colours. Window Rainbow, Prism Window, Green Splinters, Last Drop and the shadow level are older; the six levels below replaced ones that players solved in seconds.

A rainbow that only has to reach its rings is no puzzle: the light fans out on its own (`docs/DIFFICULTY.md`). So each level gives a piece another job than making a rainbow.

| # | Level | Twist | Trap | Par | Layouts | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | Rainbow Turned Over | The lens is there to change the order of the colours. | Turning and moving the grating alone. One spot comes close: blue full, green at 93 %, but red only at 44 %. | 2 | 1 (exact) | 9 |
| 4 | Red in the Shade | The mirror is a parasol for a red ring that stands in the sun. | Red reaches the ring at once, but the sun spoils it. | 2 | 1 (exact) | 20 |
| 5 | Fork in the Sun | A prism with a flat side to the sun forks it into two white beams, without a rainbow. | The rainbow first: green is full at once, and no white is left for the white ring. | 2 | 1 (exact) | 23 |
| 8 | Two Kinds of Green | The green of the grating and the green of the prism behind it meet in one ring. | The prism fills the green ring alone. The grating that red needs then takes two thirds of its light, and green drops to 52 %. | 2 | 1 (exact) | 50 |
| 9 | Yellow from Both Sides | Red comes from one rainbow of the grating, green from the other, by way of the mirror. | The grating alone brings the yellow ring red or green, never both. | 2 | 1 (exact) | 58 |
| 10 | The Drop Without Blue | Last Drop with a yellow laser: the grating turns the other way, and the last drop is green. | The remembered answer fills the red ring and leaves the white one at 92 %. | 2 | 1 (exact) | 123 |

"Exact": all layouts are counted; placements that leave the same light count once. Only The Drop Without Blue has to reach the bar of 120.

## What the light does here

- A narrow sun (`"width": 0.6`) keeps the colours of a rainbow apart. Rings then need a small `radius` (0.2) and little light (0.05 to 0.15).
- A prism at 0° forks the sunlight into two white beams, 60° up and 60° down. At 30° it makes a rainbow downwards with blue thrown back, at 90° the same upwards.
- A grating sends a third of the light straight on, still white, and a third into each rainbow.
- A lens (f 2) behind a grating changes the order of the colours. No lens was found that makes a rainbow white again.
