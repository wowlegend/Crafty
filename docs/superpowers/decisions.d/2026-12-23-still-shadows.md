# 2026-12-23: the sun's shadow map holds still, and the sun does not

- **The shadow is drawn from its own stand, not from the light** (`render/shadowAim.js`). The light turns with the sun every
  frame, so shading never steps. The map turns half a degree at a time, about the player, and slides in whole texels along
  its own axes. Turning it with the light moved every shadow edge at every redraw, up to 30 a second.
- **The cost:** a shadow lags the sun by up to half a degree, and a long one steps about 1.5 times a second (9 cm at the end of
  a 10 m tree's). That is under a texel of the phone's map. A finer step brings the crawl back; a coarser one shows its steps.
- **One rule for both renderers.** three's cascades (WebGPU, high tier) take the same stand in place of the light. They snap to
  the world's origin themselves, so far from it their edges move at each step and not between.
- Judged by three's own shadow matrices (`shadowAim.test.jsx`), not by a frame: a `look` on the low tier at noon and at a low
  sun, walking, is the check a picture can add.
