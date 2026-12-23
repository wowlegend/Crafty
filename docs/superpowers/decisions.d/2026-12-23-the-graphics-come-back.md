# A lost graphics device comes back under the same game

A phone short of memory, a driver reset or a laptop changing cards takes the WebGPU device away. The way back was a panel
and a page reload: a save, a press, a load, and a friend's visit or a fight lost. three keeps every buffer and picture in
the page's memory, so `render/graphicsBack.ts` gives the renderer a new backend and lets it send everything up again. The
world is held meanwhile, and goes on a tier lighter.

- What the card drew once and kept (the cloud fields, the far trees' pictures, the filtered sky in a blade) registers with
  `onGraphicsBack`. A new picture of that kind must too, or it is black after a loss.
- A device lost twice within a minute, or none to be had in four seconds, still gets the panel and the reload.
- WebGL keeps the panel: its one context belongs to the canvas, and the browser restores it or does not.
- Seen on a software card: the same view before and after, about seven seconds, most of it building shaders. A real card
  is not measured yet.
