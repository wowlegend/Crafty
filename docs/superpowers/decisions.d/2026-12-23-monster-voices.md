# 2026-12-23: every monster has its own voice

All ten kinds shared one growl when they saw the player, and none made a sound when hurt or killed. Each now has three voices:
seeing you, hurt (at most one every 0.55 s, and only for your own blow) and falling. `noticeVoice` and `painVoice` in
`src/audio/voicePick.js` name them; a creature without its own falls back to the shared growl and is otherwise silent.

**From what.** Animals are recordings (boar, ox, hound, hiss, rattle). A dead man's groan or a stone giant has no recording, so
those throats are synthesised by soundgen 1.7.1 and laid under recorded breath, bone, wood and fire. Its spectra show a real
voice's harmonics where filtered noise had none. `scripts/audio/bake-sfx.py` rebuilds the bank byte for byte.

**The bank is 793 KB**, up from 524 KB, so its test's limit is 850 KB. It loads after the world is entered and is cached.
Throats are 32 kHz and 48 kbps; a death has one take, since nobody hears the same mob die twice.
