# 2026-12-23: voices and music made by open models

- **55 voices are generated** (Sony's Woosh: `scripts/audio/made/`), in place of recordings mixed from lions, bears and cats and of the last
  synth spells. Two scorers trained apart (Woosh-CLAP, LAION CLAP) put the chosen takes above what they replace; where they did not
  (swing, swing:heavy, hit:flesh, hit:scale, magicExplosion, pickup) the recording stayed. Nobody has judged them by ear yet.
- **The dragon was silent.** Its move machine told the eye and never the ear. `src/audio/dragonVoice.js` gives each windup a voice, so a move
  can be heard coming.
- **Woosh is for non-commercial use.** Crafty is free (Kevin, 2026-12-23), so it may. `scripts/lab/NONCOMMERCIAL.md` lists what to replace if it
  ever charges.
- **Music is ACE-Step 1.5 (MIT)**, six scenes instead of three (`src/audio/musicScene.js`): a fight has its own, louder the more hunt you, and
  goes on for seven seconds after the last. The night's track is replaced (its fit to its own words: 0.25 against 0.08). The day and the boss keep
  their ElevenLabs tracks, which the first takes did not beat; two more seeds of each are asked for in `scripts/audio/music/songs.json`.
  Opus in Ogg: smaller, and it loops without the gap MP3 leaves; Safari plays it from 18.4, and Crafty asks for 26.3.
- The bank may now be 1.25 MB (was 0.85): fourteen new voices for the crates, fishing, the hook, the ship and the giant crab. It loads after
  the first tap and the synth voices play until it has.
- **The asset lab** (`.github/workflows/lab.yml`, `scripts/lab/`): GitHub's machines fetch free files, animate with UniMate on a Mac's GPU, and
  hand them to a cloud session through `refs/lab/*`.
