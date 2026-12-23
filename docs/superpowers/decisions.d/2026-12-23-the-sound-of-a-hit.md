# 2026-12-23: the sound of a hit

Kevin: "everything must feel very authentic and with the right 打击感, like a proper action game."

- **A blow is built when it lands, not played from a file.** Five things chosen apart: the crack of the weapon, the body it met, the knock and the low end
  for its force, and what comes off after the hold (straw, splinters, a ring). `src/audio/fightSound.ts` is the rules, `fightMixer.ts` plays them,
  `public/sfx/fight.bin` is 263 takes of 58 grains. Before, the swing and the hit were two files that ran into one blur, and all six weapons
  shared both.
- **Force sets the sound, damage does not**, as in the fight itself: a heavier blow has more low end, a lower pitch and a deeper dip.
- **A heavy blow takes the music and the world down for a blink** (`masterBus.js` `music` and `world`). The fight's own sounds go past both. A lighter
  blow inside a heavy one's dip leaves it alone, or the mix pumps.
- **The air of a swing stops on the body it meets.** A miss blows through, so the ear knows before the eye.
- **The player had no sound of being hurt.** Now it has, close and dull, by the share of their health it took.
- **Recordings first:** every grain but the low tone and the husk's three voices (Woosh) is CC0 recordings (Freesound, OpenGameArt; `scripts/audio/fight-takes.json`), found by
  title and ranked by Woosh-CLAP against a line saying what each should be. Opus in Ogg, because MP3 smears a hit backwards.
- **The hero has a breath** (`hear.effort`), recorded from two people, a high voice and a low one. Nothing plays it yet: the fight decides when, and for which body.
- Anything that fights calls `fightLine.hear?.…`; until the bank is in, the old voices play. Nobody has judged the balance by ear yet.
- **"Needs more punch"** (Kevin, 2026-12-23, of the first version). Its weight sat under 120 Hz, which a phone does not play, and
  the swing covered the start of the hit. Now every blow has a knock at 150 to 500 Hz (6 to 10 dB more there than before), a crack half as long and
  harder, a breath of quiet just before the edge lands, and a tail that makes way for the next blow. A great blow lands twice: on contact and as the hold
  ends. Heavy ones dip the music by 14 to 18 dB. Light ones barely changed in level, so that heavy has somewhere to go.
- **The fight has its own ceiling** (`presser` in `fightMixer.ts`), just under the master limiter's threshold: that one takes a quarter of a second to let go and
  pressed the hit flat with everything after it.
- **"Use the too-far one"** (Kevin, 2026-12-23, of two louder tries): every blow is as big as it can be made, a light one included, and that is the taste for every
  fight sound from here on. So force is heard in what is round a blow: everything drops away for a charged swing before it lands and for a third to half a second
  after, the place answers (a short echo from force 3), and a great blow lands twice with a hole between, the second time as the hold ends.
- **A long fight wears that out**, so blows in quick succession give up some low end and most of their drop, all of it back after a breath; heavy ones give up nothing. A
  swing through more than four bodies plays four.
