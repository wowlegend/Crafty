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
