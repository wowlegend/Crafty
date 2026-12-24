# The first seconds of play take turns, and are not judged

A rented Mac at a phone's size ran the first twenty seconds after Start at 5 to 10 frames a second: bodies, houses, missions, pictures and
sounds all came at once. In nearly every visit the picture then stood still for two seconds, 7 to 10 seconds into play.

- **Turns** (`utils/turns.ts`): once the world has been seen, each model, part and packed picture waits for a frame of its own; what can wait
  (rock shapes, far missions, fishing) goes after all of that. The night and the missions' rules do not wait: a game may be saved at dusk
  or behind a mission's shut door.
- **Nothing is judged while things still arrive** (`render/tierGovernor.ts` rule 6). The governor read the loading as a slow machine, stepped the
  tier down, which builds every lit shader again, and kept the device a tier lower for three days.
- **Fewer points first** (rule 5): a slow machine shades 0.8, then 0.65 of its points before its tier is touched. That builds nothing.
  Where the card was measured before play the tier no longer climbs in play.
- One tap asks for one track of music instead of six, and the title's moving meadow waits for the world behind it.
