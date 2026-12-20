## 2026-12-20 (slow e2e pages: what the CPU readout can and cannot say) — [LOOP]

D+1. **A blind page's native time is not drawing, so the retry readout now asks Chrome how the busy time splits.**
dragon-fight runs with lean 'blind' (no draw call at all), yet its retried "a free dragon circles" read '(program)'
82 % and 76 % on two slow runners: the reading in the shard-headroom row that the native time was GL calls into
SwiftShader is unproven, and the row now says so. The sampler cannot name native work, so `startCpuProfile`
(tests/e2e/_cpuProfile.js) also reads CDP Performance.getMetrics at its start and stop, and the [e2e-cpu] line ends
with Chrome's own count of the busy time: script (V8 with the native calls it makes), style, layout and the rest
(paint, commits). The next slow retry says whether the cost is the page's DOM or its scripts. The same readouts put 9
to 15 % in three's shader link (onFirstUse) and up to 15 % in WebGLRenderer.forceContextLoss, both load-time work, and
about 0.4 s at load in the DEV debug panel's WebGL probe, a context of its own that only the open panel and a copy
read: it is now made when one of them first asks. Reflection: I wrote "the cost is the GL calls" from three drawn-page
readouts and called the dragon page drawn without opening its spec. The fix: the [e2e-cpu] line now names the page's
lean mode next to its numbers, so no reading of it can mistake a blind page for a drawn one.
