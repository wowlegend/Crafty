# 2026-12-24: a fight stands whole in its picture, and is filmed by the Mac

Watching the scripted fight (`node scripts/visual/media.mjs --try --sheet 12 --only battle`) showed what playing it alone had not:

- The view behind the hero stood so low that both fighters were cut at the knee on any slope, and the grass between the lens and the hero filled half
  the picture. It stands a little higher and farther (`fight/fightView.ts`), and no blade grows within two metres of a lens that is behind the player.
- What burns on is no blow. Every tick of fire flashed the monster white, pushed it and made it cry out, so a real cut was one flash among many.
  `damageMob(…, seeps)` hurts and pays, and shows nothing; a friend's game is told (`q` in the `hit` packet).
- `.github/workflows/film.yml` films any shot of `scripts/visual/_shots.mjs` on the Mac, with the game's own sound, when a commit on a `claude/` branch
  says `[film battle]`. A cloud machine draws a third of a picture a second; the Mac draws the real ones.
- A brute on a hill was a pair of legs. The picture tilts, and stands further back where that is not enough, until both are in it from head to foot
  (`tilt`, `stretch`), whatever the player looks at. Over a tall one in the way it rises as high as that one is tall.
- Nothing that burns or warns stands between the lens and the hero: a warning's red wall, flames and flowers thin out there, and the mark on the ground
  leaves the hero's feet free. All of them read `sightline` (`render/seeThrough.ts`), whose `w` is 0 in the hero's own eyes, where nothing changes.
- The monsters' fire is drawn by the powers' own flame. Its noise is `render/grain.ts` now, for both.
- A blade that meets a raised guard or a shell springs back the way it came (`Fighter.back`): its own clock runs backwards for a quarter of a second,
  so every move of every weapon has its own rebound and none had to be drawn. A blade that meets a tree, a boulder or a wall (`fight/scrape.ts`) goes on,
  and throws chips or sparks: a wall that stopped it would make a corridor a worse place to fight, not a better one.
- After a last blow the eye stays where it is for a second, draws back and turns after the one who flies (`watches`, `pan` in `fight/fightView.ts`): it
  used to swing behind the hero at once, whose cape then hid the best of the fight. No body fades in the air: it lies on the ground first.
- All dust is one thing now (`fight/dust.ts`, `render/dustMaterial.ts`): billows painted once with which way each bit of them faces, lit by the sun
  or the moon and torn apart from the rim inward instead of fading. A slam's dust races out as a ring and leaves whoever struck clear in its middle.
  Steps, landings, felled trees and broken blocks throw the same.
- Smoke and dust looked like hay in the best picture: the ambient pass went on darkening them by the crevices of the grass beneath. What covers the
  ground now takes away the share it may darken (`CoverNode` in `render/nodePostFx.tsx`). It holds for every overlay in the game, mist and spells too.
- A blow on the ground drives the world's own wind out in a ring (`blow` in `render/wind.ts`, `stirredAt` in `windNode.ts`): grass bows to it, flowers a
  little. Trees, banners and chimney smoke read the wind without it: at the ring's strength they were thrown metres out of place.
- An edge that goes through tall grass cuts it: clippings in the colour of that spot fly the way the blade goes, and the cover map's own height is
  lowered there (`mow` in `render/coverMap.ts`), so every kind of grass the game draws stands short until its chunk is made again.
- A page whose clock a tool holds gives everything that is loading its turn at once (`worldSeen(null)` in `scripts/visual/media.mjs`): since models take
  a frame each, a film began before the hero and the houses had come.
- What a slam leaves is a bowl of bare earth broken into tipped plates (`fight/scars.ts`), painted once and laid over the land, lit as
  the land is. Cracks that ran out from the middle looked like roots from above. The lines that were
  drawn for cracks looked like lines once the grass over them was cut.
- Leaves between a lens that stands off and its hero wither from their rims (`treeNodeMaterial.ts`, `sward/leafShaders.ts`): under a tree they were half
  the picture.
- A lit blade's fire is one sheet laid through where the blade was in the last tenth of a second (`makeStream` in `powers/fx/held.ts`), and frost, storm
  and void have theirs. Seven tongues set along the steel looked like the teeth of a saw. It is laid after the hero is posed (`grip.posed`): a frame
  earlier it hung in the air behind the swing. Through the hero's own eyes it is shorter and thin at the lens, or it fills the picture.
- A lit blade sounds of what it is lit with, in the air and in the bite (`LIT` in `audio/fightSound.ts`), on top of all the steel's own layers, so a hit
  keeps its weight. Its element is told to friends (`NOTE.lit`), who see it burn; they hear their own.
- Grass that a fight has cut lies for 50 s and comes up again over the next 30 (`coverMap.grow`). Cut for good, a meadow by the village went bald.

**Fire burns round the hero.** A burning patch thinned only the flames whose foot stood well before the hero, so tongues at the hero's feet covered them.
Now every puff that is drawn before the hero opens in the hero's own upright shape on the screen (`hazardPuffMaterial.ts` and its node twin).

**The arc behind a lit blade is thin where the blade was slow.** Where a cut turned back into the next, the sheet lay folded, with an edge as if cut by scissors and a row of teeth along it.
Each corner now carries how fast the blade was there and which way the sheet faces (`aWay`, `powers/fx/held.ts`), and both looks thin it by that.

**The lens keeps out of the grass.** A look up, or land that rises behind the hero, brought it down to 0.25 m over the ground: under the sheet of a burning patch, which hangs 0.32 m up,
and the sheet stood across the picture as an orange wall. It now keeps about 0.85 m (`KEEPS`, `fight/fightView.ts`), and a mark is never drawn from below (`hazardMarkMaterial.ts` and its node twin).
