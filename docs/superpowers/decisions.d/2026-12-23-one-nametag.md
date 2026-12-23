# 2026-12-23: one text for nametags, and no font from another host

On WebGL the game's nametags used drei's `<Text>`, which fetches its font from cdn.jsdelivr.net and suspends until it has it.
They sit in the scene's boundary beside the world and the player. With that host blocked, the world never started and the
player hung at the spawn height for good: seen on a build served to a browser that cannot reach jsDelivr, before (still at
y 120 after a minute) and after (standing on the Hearth at 52.95). jsDelivr is not dependable in mainland China.

`render/canvasText.jsx`, which WebGPU already used, now draws them under both renderers. drei's text and troika leave the
bundle: 73 KB less at boot.
