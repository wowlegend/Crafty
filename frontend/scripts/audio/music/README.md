# The music

The night, the fight, the temple and the pirates are made by ACE-Step 1.5 XL turbo (<https://huggingface.co/ACE-Step/acestep-v15-xl-turbo-diffusers>, MIT) on a processor: about a
minute for 80 seconds of music on four cores. `songs.json` has what was asked for, and which take plays. The day and the
boss are ElevenLabs' tracks, which the first takes of these two did not better.

    python3 -m pip install torch diffusers transformers librosa soundfile      # diffusers 0.43 or newer
    python3 make.py songs.json <model folder> takes/      # every seed of every song
    python3 loop.py songs.json takes/ ../../../public/music   # the chosen seeds, looped on the bar, at one loudness, as Opus

`loop.py` finds the two points a whole number of bars apart that sound most alike, joins them with a short crossfade and prints how alike
they are against a typical pair (`join` well under `median` is a loop nobody hears). To add a scene: a song here, a line in
`src/audio/musicScene.ts`. A take is chosen by ear where somebody can listen; until then by the scores `make.py` cannot give: no clipping,
no silence, a steady tempo, the closest match to its own words by CLAP.

The boss's track came as 40 seconds with an ending (`boss.mp3`, in git until 25 December 2026). What plays is its fight: the sixteen bars, at 150 beats a minute,
between the quiet opening and the last chord. That chord goes into the first bar, so the way round is the band playing on:

    ffmpeg -i boss.mp3 -i boss.mp3 -filter_complex "[0]atrim=32.42:33.02,asetpts=PTS-STARTPTS[a];[1]atrim=6.82:32.42,asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=0.6:c1=qsin:c2=qsin" -c:a libopus -b:a 128k -map_metadata -1 -fflags +bitexact boss.ogg
