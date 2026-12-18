## 2026-12-18 (the sun's shadow in cascades under WebGPU) — [LOOP]

D+1. **Under WebGPU the sun's shadow is three cascades over the view, sharp at the feet and reaching as far as the one
map did** (frontend/src/render/sunCascades.js, sunCascadesNode.js, Atmosphere.jsx; plan
docs/superpowers/plans/2026-12-18-sun-cascades-tasks.md). One map over the loaded square gave low 6.4 texels a metre,
med 9.1 and high 14.2: an 11 cm texel at med, so block edges in shadow were stepped and crawled as the frustum moved.
three r187's CSMShadowNode now splits the view at low 8 / 20 / 40 m, med 11 / 28 / 56 and high 10 / 28 / 72, each
cascade at the tier's map size, with fade between them: the near cascade carries about 20, 30 and 65 texels a metre, at
least three times the single map's at every tier (sunCascades.test.js), and the far split is the old map's reach, so
nothing that cast a shadow stops casting one. The splits follow a tier change in place. Cascades follow the view, so a
camera move joins the on-demand schedule's dynamic reasons, and a due render marks every cascade. Only the WebGPU
renderer installs the maker, so the WebGL fallback keeps its one map and never loads the node (vite keeps it out of the
boot three chunk). Frame cost on a real GPU joins REVIEW:webgpu:taau-frame-cost. Reflection: a gate that pins a memo's
dependency list (shadow-frustum-follows-player) went red when the tier joined that list; new data a component needs
goes in a prop of its own rather than into a memo another gate reads, so each gate keeps reading one derivation.

D+2. **The look sheet's publish retries a GitHub that is briefly unreachable** (.github/workflows/look.yml). On this PR's
first look run the judge passed both renderers, then the publish push failed with "Couldn't connect to server", which
reds the look check and so stops land.mjs, and leaves no sheet to read. The ref lookup and the push now try five times,
20 s apart and growing; a missing ref is told from an unreachable host by `ls-remote`'s output, not its exit code.
Reflection: a step that only reports a verdict must not be the step that decides it; a network hiccup after the judge
is a retry, not a red. The same run caught what the local checks did not: cascadeTexelsPerMetre, read only by its tests, failed knip production, which runs only in CI; it now carries @internal like the other test-only exports. A new module runs `npm run knip:production` before its first push.
