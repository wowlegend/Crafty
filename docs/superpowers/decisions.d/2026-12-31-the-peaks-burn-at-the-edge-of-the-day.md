# The peaks burn at the edge of the day (2026-12-31)

**What a player sees.** Before sunrise and after sunset the high mountains glow rose while the land under them is still, or already, in blue shade: at
the first dawn it is the great mountain, in front of whoever has just stepped out of the door. And under a red sky the houses, the trees and the grass
have its colour, where they stood teal under a burning one.

**Why.** Walking every land at six in the evening, the last light was the weakest hour of the day: the finest sky and the dullest ground. The light on
the land had no key of its own at the moment the sun is on the horizon, only the gold one before it and the blue one after it, while the sky's palette did.

**How.** `render/afterglow.ts` says how red the hour is, what sun is on a peak and from how many metres up; `mood.ts` lays the red over the hour's light, and
the sky's light (`skyLightNode.ts`) puts the sun on what stands higher than that line. The great range has its own, painted by the shadows it was baked with
(`farRange.ts`). A closed sky, a storm, a blood moon and the dragon have none of it. What grows keeps its colour until the red has gone (`coverNodes.ts` `nightShare`).

**And in a storm.** Under a closed sky the light at dusk was half as bright again as at midday, and the blue of a clear evening: teal land under black cloud. It is
no brighter there now than the day's, and nearer to grey, so that the lamps of a village are what one sees.

**What it costs.** Two dot products and a `smoothstep` for a lit point; no pass and no picture.
