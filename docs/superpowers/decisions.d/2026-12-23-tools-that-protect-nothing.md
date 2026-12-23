# Tools, and tests of tools, that protected nothing a player would notice, are gone

- **Rule.** A script stays if somebody runs it. A test of a script stays only where the script failing in silence would let
  a bad change reach players, and then it is the few cases that prove that: the train and the guard, `opsec-scan`, the types
  check, `prod-smoke`. A test of a spec's helper is one case each, in `tests/gates/spec-verdicts.test.js`: the helper says no
  to what a broken game gives it.
- **Gone.** The ten-minute First Night bot and its workflow (`scripts/play/playtest.mjs night` plays a night in seconds, and
  the beats all run in `first-night.spec.js`); the power, boot-byte, flake, coverage and mutation scripts; six one-off
  visual probes (`local-eyes.mjs`, `ui-eyes.mjs` and `travel-eyes.mjs` do their work); the lookbook's clips, hands, HUD,
  self, combat, material, power and pass-timing modes. `lookbook.mjs` shoots what the `look` label asks for: `eye`, `hero`,
  `wild`, `dragon`. To price a pass or a setting, compare two builds with `scripts/perf/play-perf.mjs`.
- **Gone from the game.** The pass timer, the `?perf=` probe, the capture clock and the dev bridge's capture fixtures. The
  lookbook's seam keeps only methods a tool calls. Capture mode itself can no longer be entered; its `isCaptureMode()`
  checks are still in about sixty source files and can go in one quiet sweep.
