# The missions wear real stone

- **`render/surface.ts` lays photographs over any mesh** (stone, marble, tiles, rock, metal, planks, bark; ambientCG, CC0,
  baked small by `scripts/art/bake-surfaces.py`). `missions/pieces.tsx` holds the shapes built from it: blocks, rocks,
  bells, coral, rings. A new mission uses these and never the toon `Cube` with its black outline.
- **A mission's walls are drawn twice.** The voxels stay what is stood on; `missions/stonework.ts` draws each face a player
  can see a centimetre over them, coloured by the mission (`shade`). Why not in the land's own texture: those tiles are 64
  texels and shared by the whole world.
- **The ambient light reads the shape's normal, not the relief's** (`nodePostFx.jsx`). With the relief's, every groove
  counted as sealed off and was drawn as a black line.
- **One node graph a photograph.** three builds a program for each graph it has not met; one a material took twice as long
  to draw its first frame.
