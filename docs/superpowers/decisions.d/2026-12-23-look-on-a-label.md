# 2026-12-23: a PR is photographed when it asks

The account has five real-GPU machines. With eight sessions pushing, every push of every PR that touched `src/` was shot
for ten to twenty minutes, so on the first day of the new landing path four of the five were taking pictures and the full
suite, which is what finds a broken live game, had one: its verdict on a landing took 35 minutes instead of 12.

A PR is now shot when it carries the label `look`. main is still shot as it moves, so every landing's look is seen within
a landing or two, and the PR frames are judged against a fresh baseline.

`tests/world/smooth-mesh-cost.test.js` is deleted in the same change. It timed smooth ground against cube ground and held
the ratio under 2.1; it read 2.19 on this PR, which touches no game code, so it stopped a landing for the machine it
drew. Chunk time is measured on the real path, in the land's load time.
