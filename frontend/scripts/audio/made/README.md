# Sounds made by a model

`made.json` has each file's words, seed and which take of how many it was. Made with Woosh-DFlow by Sony AI
(<https://github.com/SonyResearch/Woosh>, code Apache-2.0, weights CC BY-NC 4.0: fine while Crafty is free; on the list in
`docs/licences/NONCOMMERCIAL.md`). It runs on a processor: about 0.4 s a take on four cores, four steps, `cfg` 4.5.

To make or redo a voice: ask for eight takes of a short plain sentence ("Huge dragon growls, low guttural rumble"), 1 to 5 s each.
Score them against a plainer description with two models that never saw each other (Woosh-CLAP, and `laion/clap-htsat-unfused` in
transformers), keep the takes both put first, cut them to start on the sound (a hit's loudest moment within 50 ms) and save them
here as `<voice>-<n>.mp3`, a colon in the name written `_`. Then add the voice to `MADE` in `../bake-sfx.py` and run that.
The scorers cannot tell nice from nasty: listen.
