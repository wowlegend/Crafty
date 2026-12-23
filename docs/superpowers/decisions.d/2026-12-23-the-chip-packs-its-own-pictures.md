# The graphics chip packs the models' pictures itself

A model's pictures lay in the chip's memory as plain colour: 5.6 MB for a 1024 picture with its smaller steps, 17 MB a body,
38 MB a hero. In the village with a hero, its people and two monsters that was 442 MB of graphics memory in all. It is now 280.

**What was tried.** Pictures packed beforehand (KTX2, the Basis encoder) kept to the size of today's WebP are ETC1S, about
29 dB from the original: from two metres it looks the same, and on the hero's shoulder plate the blocks show. The kinds
that hold up (UASTC, 36 to 39 dB) weigh three to five times the WebP on the way to the player. Both also need half a megabyte
of unpacker.

**What it is.** The files stay WebP. As a model arrives, a compute shader (`render/packWgsl.ts`) makes the smaller steps and
packs every four by four texels into 128 bits, as ASTC on phones, tablets and Apple's chips and as BC7 elsewhere: 34 to 44 dB,
which side by side cannot be told from the plain picture. The packed bytes are read back and handed to three as an ordinary compressed
texture, so a card that is lost and comes back gets them again with no more work.

WebGL keeps plain pictures: it has no compute, and what still draws with it is old or a test.
