# 2026-12-23: weapons with real materials

Kevin picked real materials and fine detail in bright colours, without the black outlines ("3 is good, but the colors are too dim / dark,
more vibrant bright colours ?"), and a player asked for many more weapons in five rarities. `scripts/art/forge` makes them: shapes and
materials in Python, baked in Blender to one texture set a weapon. `render/heldLook.js` draws them.

- **Baked textures on plain glTF materials,** not procedural shaders: one file serves both renderers, and any later shared material
  can take the pictures over. AVIF, which every browser on our list reads, keeps a weapon at 150 to 430 KB.
- **Held things mirror a sky.** Metal with nothing to reflect is black, and the game had no environment light. `makeHeldSky`
  paints a 128 x 64 picture from the sky frame's own colours, repainted only when they change, and turns it against the head.
  Only the viewmodel scene uses it.
- **Ice is three draws of one shape** (far walls, near walls, reflections added), because a see-through surface fades its own
  highlights. Real refraction would need a copy of the frame.
- The first six: militia sword, bramble blade, Emberbrand, Stormcaller, Sunsplitter, Everfrost. Nothing gives them yet; the crates will.
