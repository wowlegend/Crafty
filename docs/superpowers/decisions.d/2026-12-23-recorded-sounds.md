# 2026-12-23: Crafty's sounds are recorded, and know what they strike

Every sound was a synthesized tone: a block broke with a 150 Hz sawtooth and a step was 50 ms of noise too quiet to hear.
45 voices (123 takes, 524 KB in one file, fetched after the first gesture) now come from recordings: steps and landings by
ground, hits by what the monster is made of, breaks and places by block, blades, growls, the dragon's roar, thunder.

- **Source:** earshot 1.0.0 by Leon Lin (MIT, made from CC0 recordings), through the npm package `@storytype/sounds-earshot`
  1.6.1, read as data. It may be kept in a public repo; NOTICE, Credits and `public/sfx/CREDITS.md` carry what it asks for.
  ElevenLabs effects were not used: its terms bar handing out the files on their own, which a public repo does.
- **Mixed offline** (`scripts/audio/bake-sfx.py`), not in the browser as the October plan had it: one source node a voice, no
  per-frame cost, and a mix is a line in a table.
- **Levels** were set by measurement beside the synth voices. Nobody has judged them by ear; that is Kevin's. `?sfx=synth`
  plays the old ones for comparison.
- The swing's second synth strike, 100 ms after the whoosh on every swing, is gone with `attackSounds.js`: it sounded a hit on
  a miss.
- Still synth: the musical stings, the Aspect motifs, spells in flight. If the bank never loads, everything is.
