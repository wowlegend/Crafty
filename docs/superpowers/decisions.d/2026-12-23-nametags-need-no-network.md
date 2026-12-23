# Nametags need no network (2026-12-23)

drei's `<Text>` (troika) asks cdn.jsdelivr.net for a font index before it draws a letter and suspends until answered. The
terrain waits under the same Suspense, so on the WebGL renderer a player whose network refuses that host hung in the sky
over no ground, for good. The canvas-drawn label the WebGPU renderer already used now serves both, and `Text.jsx` is gone.
