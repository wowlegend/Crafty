# The picture's working layers weigh a third less

At a phone's size some 23 layers as large as the screen were held at once, 87 MB of a phone's graphics memory and the most a
phone moves in a frame. Two were depth buffers that nobody read (the canvas's own, since only the chain draws to it, and the
one three gives every full-screen target), and the lit world, its copy behind the water and the picture after the ambient
light were held in half floats.

- Those three are 11-11-10 floats now (`render/leanColour.ts`). Each number is rounded up or down by chance, so the sky shows no
  steps and nothing drifts. The two pictures that the temporal chain keeps from frame to frame stay in half floats: there the
  chance would add up to grain. The motion stays too, since its alpha carries what overlays cover.
- three makes a shader's output of three numbers for a picture in RGB, and then nothing can be blended by alpha; so the picture stays
  RGBA to three and only the card is told the format (`internalFormat`).
- The sun's shadow maps hold 16 bits. Over the sun's 400 m that steps by 6 mm; the step off the surface was 15 mm and is 18.

At a phone's size with medium quality: 27 MB less (338 to 311 in one place). At a laptop's three maps: 25 MB less for the shadows alone.
