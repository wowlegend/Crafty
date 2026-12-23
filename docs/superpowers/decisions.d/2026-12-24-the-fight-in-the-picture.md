# 2026-12-24: a fight stands whole in its picture, and is filmed by the Mac

Watching the scripted fight (`node scripts/visual/media.mjs --try --sheet 12 --only battle`) showed what playing it alone had not:

- The view behind the hero stood so low that both fighters were cut at the knee on any slope, and the grass between the lens and the hero filled half
  the picture. It stands a little higher and farther (`fight/fightView.ts`), and no blade grows within two metres of a lens that is behind the player.
- What burns on is no blow. Every tick of fire flashed the monster white, pushed it and made it cry out, so a real cut was one flash among many.
  `damageMob(…, seeps)` hurts and pays, and shows nothing; a friend's game is told (`q` in the `hit` packet).
- `.github/workflows/film.yml` films any shot of `scripts/visual/_shots.mjs` on the Mac, with the game's own sound, when a commit on a `claude/` branch
  says `[film battle]`. A cloud machine draws a third of a picture a second; the Mac draws the real ones.
