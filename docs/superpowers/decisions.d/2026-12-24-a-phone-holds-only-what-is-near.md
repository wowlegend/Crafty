# A phone holds only the pictures of what is near (2026-12-24)

On an iPhone the page and the graphics chip share one memory, and the game dropping back to the title in a busy fight is
most likely that memory running out.

- **The page's own copy goes.** Once the graphics chip has a packed picture, `render/packPictures.ts` empties the page's copy of
  its big steps, and the model's file goes with it (`gltf.parser`). Thirteen models kept 95 MB in the page; they keep 11.
- **A kind nobody is near goes small.** A body asks for its pictures (`wantPictures`) while the camera is within 50 m of it.
  Twenty seconds after the last asked, the chip is left with the steps of 128 pixels and under, about a sixtieth of the
  whole, and that is what a body that far off shows anyway. Coming near reads the pictures from the file again (the browser
  has it) and packs them. A hand, a weapon and a hero never ask, so theirs stay whole.
- **Why not unload the whole model:** its shape is small beside its pictures, and its shaders would be built again, which stops the game.
- **A lost graphics chip:** the small steps are in the page and go up at once, then the rest is read again.

A monster whose model is still on its way is not drawn, stands still and can't strike; then it rises out of the ground. The
dark capsule that stood there is gone.
