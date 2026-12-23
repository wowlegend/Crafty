# The page lets go of a picture once the card has it (2026-12-23)

A real iPhone dropped the game back to the title in busy fights and on fast runs. Nothing in the game reloads it there, so
Safari ending the page for its memory is the likely cause; that is not proven. Counted at that phone's size on high, the game
held about 1.8 GB after a run: three keeps every picture in the page for as long as its texture lives, so each was held twice.

`render/letGo.ts` drops the page's copy as it is uploaded and brings it back when three asks for it again (a lost device, a
second texture of the same picture): from its file where there is one, else from a Blob, which the browser keeps outside the
page. A model's file goes once it is read. The far trees' two sheets share one depth buffer, gone once they are drawn.

`node scripts/perf/memory.mjs --software`, 956x360 at 3, high, MB (before is the day's main without #421, which packs the characters):

| | card | page | pictures |
|---|---|---|---|
| on arrival | 660 to 470 | 409 to 299 | 203 to 18 |
| after 420 m | 822 to 520 | 485 to 339 | 363 to 18 |
| crowded night | 840 to 537 | 475 to 336 | 387 to 18 |
