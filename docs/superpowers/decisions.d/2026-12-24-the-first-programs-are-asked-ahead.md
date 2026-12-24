# 2026-12-24: the first picture's programs are asked of the card as the page opens

On a first visit the browser builds every graphics program the game draws with. Built one at a time on GitHub's Mac, those the first picture waited
for came to 8 to 10 seconds: the ground 1.9 s, the glow's six 2.2 s together, the sky 1.1 s, the block in the hand's two 1.1 s, the water 0.8 s.
And they were asked for one to three seconds after the card was open, once React, the physics and the scene had set themselves up.

- **The glow and the held block no longer hold the first picture up.** They come in after it; the glow over 0.6 s, once all its passes are built.
- **The rest are asked for from a list as soon as the card is open and has been timed** (`src/render/askAhead.ts`), and the renderer is handed them when it comes for
  the same. The list is made by `npm run build` (`scripts/assets/first-programs.mjs`), which runs the game from the title to the world in Node, against
  a page and a card that only write down what they are asked. No browser, 40 seconds. So it is never out of date, and nobody keeps it.
- **What follows the first picture is on a second list**, 76 programs, asked for two at a time once the first are built: the hand's, the houses' and
  the people's first. In the order the scene is drawn the people came 25 seconds after Start on that Mac, and the held block after 15.
- **A program has to be the same text every time for that** (`src/render/samePrograms.ts`): numbers in 32 bits, since V8's own sines differ
  between versions in the sixteenth digit; functions counted within the program; the frame's shared numbers in one order.

On a first visit the list waits for the card's speed test, 0.6 s at most: with the card at the ground's program, it would read slow and the device be
left at a lower quality for a month. The offline copy never keeps the lists, or a returning player's page would ask for the last version's.

What is not on the list, or differs, is built as before, so a wrong list costs time and nothing else. Of the 33 programs a
browser asked for in its first minute and a half all were on the lists (24 Dec). The phone check says how many were taken up.

Later that day: three builds some programs on the spot (`createRenderPipeline`: the smaller steps of a picture, what draws into a new target), and the
card does nothing else until such a one is there. The lists hold them too now, before all else, and `handOut` gives the one that is built. Asked for
before it is, it is built on the spot as before. On the rented Mac that takes the sun's, the shafts' and the blur's off the seconds after the world
shows, and does not shorten a visit's longest stop, which comes one to three seconds after Start: a visit without a single one had it too. In Chrome's
own trace the card's process is then drawing the page itself, words and panels, and building its own programs for them, more than half of its time.
Safari does not draw a page that way. Also tried and left out: a fight's programs waiting until the picture lacks none (no difference in two rounds).
