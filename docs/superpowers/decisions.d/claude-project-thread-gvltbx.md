## 2026-12-18 (World W2: the WebGPU sky draws again) — [LOOP]

D+1. **Under the WebGPU renderer the sky dome, sparks, ink outlines, light motes and the sword ribbon draw again.**
PR #142's real-GPU look log under WebGPU (the default renderer) warned "Invalid RenderPipeline" for `sky dome (node)`,
`sparks (node)` and `ink outline (node)`, and its frames showed a flat white or peach sky with no gradient or clouds.
With TRAA the world pass draws into four targets at once (colour, albedo, packed normal, velocity), and three adds them
only to a node material whose colour goes through `colorNode`: each of these five set `fragmentNode`, whose program
writes one output, so WebGPU rejected the pipeline and skipped the draw. They set `colorNode` now, which is the same
colour through `MeshBasicNodeMaterial` (no lights, no environment map, no fog on these), plus the pass's other targets.
`tests/gates/node-material-mrt-gates.test.jsx` finds every `create*NodeMaterial` factory in `src` by glob, builds each
by WGSL for the pass's own targets (the transparent ones for a transparent material), and counts the entry point's
outputs against the targets; reverting the sky dome, the sparks or the ribbon to `fragmentNode` goes red. This, not
the fog (item 784), is why WebGPU frames looked whiter than WebGL ones: the haze was blending toward a sky that was
only the background colour. `REVIEW:world-w2:webgpu-sky-missing` closes here; `REVIEW:world-w2:cliff-block-grid`
closes on item 787 with #142's frames.

D+2. **Reflection, and the process fix.** The defect was visible in every WebGPU look run since TRAA shipped, as a
console warning nobody read and as a sky I explained twice with the wrong cause (fog, item 784). A pipeline that WebGPU
rejects is a silent missing draw, and CI's e2e cannot see it: there the WebGPU renderer runs on its WebGL 2 backend,
which lets a program write fewer outputs than the targets. The fix in this PR is the offline gate above, which covers
every future node material without being listed, and a rule in `.claude/rules/game-code.md` (a node material sets
`colorNode`). The lookbook's WebGPU arm still only counts such warnings: `REVIEW:world-w2:look-gpu-validation` asks it
to flag them and fail, for any other validation error a real GPU meets. `land.mjs prepare` also stopped on this branch, which already
held main: the merge made no commit, so `HEAD^2` did not exist; it now skips the registry collapse when nothing merged.
