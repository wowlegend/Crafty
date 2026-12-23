# Nothing on the page waits for the graphics card

- **Words and glows** (nametags, damage numbers, the dragon's fire, the marks over a friend) are painted on a canvas that
  the processor holds and handed over as pixels (`render/paintedTexture.ts`). three's CanvasTexture copies on the card, and
  the browser waits there for everything asked of the card before: up to a second while shaders were being built.
- **The picture behind the water** is copied once for its colour and once for its depth, between the opaque world's draw and
  the transparent one's (`render/behindNodes.ts`). Each `viewportSharedTexture(uv)` or `viewportDepthTexture(uv)` in a
  material makes its own copy and breaks the pass off to do it: the sea made eleven a frame. Read the picture through
  `colourBehind` and `depthBehind`.
- **The sound device** is opened after the title is drawn, or at the first press: it held the page for three quarters of a
  second on the Mac runner. **The models' unpacker** comes with the first model, since its WebAssembly starts as its module
  runs.
