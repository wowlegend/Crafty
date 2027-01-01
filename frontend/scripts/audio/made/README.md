# Voices cut from real recordings

Every take here is cut from recordings that anybody may use for anything (CC0), from freesound.org: `made.json` has each take's recordings, where
in them it is cut, how it is slowed and how the layers lie, and `public/sfx/CREDITS.md` thanks who recorded them. A lion slowed to half its
pace under an alligator is a dragon.

To make a voice again, put its recordings in a folder as `<id>.wav` and run `python3 ../cut-voices.py <folder> <voice>`, then `../bake-sfx.py`
(or `../bake-fight.py` for the husk's own). FSD50K on Hugging Face holds them all, each under its freesound id.

To find better ones: score cuts of many recordings against a plain sentence ("A zombie groans") with CLAP (`laion/clap-htsat-unfused`),
and keep the highest. It hears what a thing is. It cannot tell nice from nasty, nor whether a blow starts on its strike: look at the wave, and listen.
