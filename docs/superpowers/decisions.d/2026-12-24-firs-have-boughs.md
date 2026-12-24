# Firs have boughs

- A leaf of a fir near you was one long broad blade. It is now a spray: a stalk with shoots down both sides and needles on each shoot, cut in the
  fragment from the same strip of corners every other leaf uses (`shaped`, `render/sward/leafShaders.ts`), so it adds no triangles.
- In the snow lands the snow lies on those sprays, by the bough and only where one shows its upper side (`LADEN`, `render/sward/twigs.ts`). The painted
  pillows of snow stay for the plain trees and for those afar.
- Firs some way off had boughs at their foot and a bare green cone above. Afar only the first part of a tree's twigs is drawn, and a fir grows them from
  the ground up. They are mixed once, when the tree is grown (`mixed`, `render/sward/twigs.ts`); a test in `crowns.test.ts` keeps it so.
- A dense wood held 65,000 twigs in sight where the lists took 49,000, and the trees told last stood bare too. A fir has twice an oak's twigs, so from about 25
  metres it wears half of them with twice the sprays on each, and the lists take 65,000 (`crowns.ts`, `leafShaders.ts`).
- On a phone's size a snow wood held 39,000 twigs in sight where its shorter lists took 24,500, and a third of the firs stood as bare poles, now that no painted
  snow hides it. A touch screen's fir wears at most three quarters of its sprays, half as many as a computer's from about 12 metres, each larger, and
  its lists take 49,000 twigs and 197,000 leaves: 3 MB more (`thin`, `crowns.ts`). `DRAW_SEARCH='grass=small'` at `--size 1912x880 --drawn 24` shows it.
- What it costs in a snow wood, on the rented M1: a laptop 3 of 39 ms, part of it the boughs that were missing. A phone's size takes no more than before (11.4 and 10.4 ms, medians of six).
