# The 28 creatures wear real skin (2026-12-24)

Fur in fine strands, wet hide, chipped slate, fleece, brass and grained wood in place of one smooth plastic. Every model is baked again
from its own clay (`scripts/art/sculpt/build-all.sh`, which now lists them with their sizes) and the Field Guide's portraits are drawn
again from them. The young have maps of 768 where they had 512, because strands and scales are lost at 512: about a megabyte more of
graphics memory for each of their kinds while one is near, and nothing once it is not (`render/nearPictures.ts`). A creature is fetched
when it is first met, a third larger than it was.
