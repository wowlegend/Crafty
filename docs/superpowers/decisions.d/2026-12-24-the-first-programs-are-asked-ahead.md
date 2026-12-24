# 2026-12-24: the first picture's programs are asked of the card as the page opens

On a first visit the browser builds every graphics program the game draws with. Built one at a time on GitHub's Mac, those the first picture waited
for came to 8 to 10 seconds: the ground 1.9 s, the glow's six 2.2 s together, the sky 1.1 s, the block in the hand's two 1.1 s, the water 0.8 s.
And they were asked for one to three seconds after the card was open, once React, the physics and the scene had set themselves up.

- **The glow and the held block no longer hold the first picture up.** They come in after it; the glow over 0.6 s, once all its passes are built.
- **The rest are asked for from a list as soon as the card is open** (`src/render/askAhead.ts`), and the renderer is handed them when it comes for
  the same. The list is made by `npm run build` (`scripts/assets/first-programs.mjs`), which runs the game from the title to the world in Node, against
  a page and a card that only write down what they are asked. No browser, 13 seconds, 37 KB. So it is never out of date, and nobody keeps it.
- **A program has to be the same text every time for that** (`src/render/samePrograms.ts`): numbers in 32 bits, since V8's own sines differ
  between versions in the sixteenth digit; functions counted within the program; the frame's shared numbers in one order.

What is not on the list, or differs, is built as before, so a wrong list costs time and nothing else. The phone check says how many were taken up.
