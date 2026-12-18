## 2026-12-18 (World W2: regions that read as places) — [LOOP]

D+1. **Beyond the home valley, the climate comes from a second, slower field, so a biome is a region about a kilometre
across, not a 150 m patch.** `world/heightAt.js climateFields` blends moisture and temperature from noise at 0.0003
cycles a metre (with a faint 0.01 fray so a border wanders) by `wildness`, the same weight that raises the wild lands:
zero in the home valley and the lair's arena, whose every column keeps the climate it had. Measured on seed 12345 over
an 8 km square of wild land, the area-weighted region span is 960 m (105 m before) and every biome's share of the land
moves by two points or less, so nothing new grows and nothing goes missing. `tests/world/regions.test.js` holds the
span, the shares and the untouched valley and arena, each against the old construction as its control; three mutants
go red (home frequency, a loud fray, the lair blended by distance alone). No height moved. The seed and smooth-ground
fingerprints of the wild columns and chunks (-375, -375) and (2, 153) were retaken on purpose; the home valley's kept
theirs, which is the proof the valley did not change. Closes REVIEW:world-w1:regions.

D+2. **Reflection.** The two fingerprint gates did their job: they went red the moment the wild climate moved and stayed
green on every home chunk, which separated the change I meant from any I did not. Retaking them took throwaway probes
through the worker's message handler, and one mutant read COULD NOT CHECK because its anchor line occurs twice in
`heightAt.js`; `mutate.sh` refused rather than guess, as it should. Process fix: each fingerprint gate's header now
says which pins this change retook and why, so the next change that moves wild terrain retakes the same pins and
names them, instead of loosening a tolerance.
