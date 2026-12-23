# The music

The night, the fight, the temple and the pirates are made by ACE-Step 1.5 XL turbo (<https://huggingface.co/ACE-Step/acestep-v15-xl-turbo-diffusers>, MIT) on a processor: about a
minute for 80 seconds of music on four cores. `songs.json` has what was asked for, and which take plays (none for the day and the
boss: their first takes were no better than the ElevenLabs tracks the game already has, by CLAP 0.45 against 0.49 and 0.50 against 0.56).

    python3 -m pip install torch diffusers transformers librosa soundfile      # diffusers 0.43 or newer
    python3 make.py songs.json <model folder> takes/      # every seed of every song
    python3 loop.py songs.json takes/ ../../../public/music   # the chosen seeds, looped on the bar, at one loudness, as Opus

`loop.py` finds the two points a whole number of bars apart that sound most alike, joins them with a short crossfade and prints how alike
they are against a typical pair (`join` well under `median` is a loop nobody hears). To add a scene: a song here, a line in
`src/audio/musicScene.js`. A take is chosen by ear where somebody can listen; until then by the scores `make.py` cannot give: no clipping,
no silence, a steady tempo, the closest match to its own words by CLAP.
