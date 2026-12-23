# Gold is where the world has been mended

The look Kevin picked is bright and natural everywhere, with gold light only at magic places. `render/mendedGold.ts` is that
gold for anything made of stone: a mesh says how far it has mended (`userData.mended`, 0 to 1) and its cracks fill from the
foot up. The shrines wear it first: cracked while they sleep, mended before the eyes of who wakes them.

- **One block of numbers and not a picture for each thing.** 96 cubed distances to the nearest crack, repeating through
  space, worked out in a worker (no download). A picture laid from three sides broke the lines where the sides met; cracks
  worked out in the shader cost some fifty times the reads.
- **The same amount everywhere looked like lava.** What made it gold was thin pale lines, little light on the stone beside
  them, and half of each crack left closed on a great monument.
- **Never on houses, tools, coins, warnings or buttons.** It means one thing.
