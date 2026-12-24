# What a graphics program costs to build

Timed one after another on a cold rented Mac (Chrome, WebGPU), 25 December 2026. A first visit builds 97 of them at medium: 38 s of work, three at a
time, and that is what the first half minute is made of. A traced visit spent 20 of its 25 s in Metal reading shader text.

| In a program | ms more |
|---|---|
| nothing at all | 15 |
| each *kind* of picture a stage reads (plain, array, cube, 3D, whole numbers), however often, `textureLoad` and `textureDimensions` too | 140 |
| a depth picture | 75 |
| matrices, a stage | 30 |
| a storage buffer, an array in the uniforms, more varyings, blending, a second target | 0 |
| the very same text again, with another blend | 1 |
| the text itself | about 12 a KB |

So: numbers go in a buffer and not in a picture (`render/fewLookUps.ts`: the land's places, a body's bones). A stage that reads a plain picture and an
array pays twice. Two materials whose shaders come out the same share the work.

Tried and not kept: all 97 rewritten by naga and SPIRV-Tools to a third fewer steps. 8 % faster, and as much came of making three's private variables
the main function's own (`render/samePrograms.ts`), which needs no tool.
