# The picture's working layers weigh less

At a phone's size some 23 layers as large as the screen were held at once, 87 MB of a phone's graphics memory. Two were depth
buffers that nobody read: the canvas's own, since only the chain draws to it, and the one three gives every full-screen target.
They are gone. The picture after the ambient light is an 11-11-10 float now (`render/leanColour.ts`), each number rounded up or
down by chance so that no sky shows steps.

- The world's own picture stays in half floats. In 11-11-10 the meadow, the sky and the water looked the same, but smoke by night
  lost 6 of 150 steps of blue: it is a dozen faint layers blended one over the other, each rounded down.
- The two pictures the temporal chain keeps stay too: there the chance would add up to grain.
- The sun's shadow maps hold 16 bits. Over the sun's 400 m that steps by 6 mm; the step off the surface was 15 mm and is 18.

At a phone's size with medium quality: 20 MB less. At a laptop's full size: 31 for the canvas's depth, 22 for the lit picture, 25 for
its three shadow maps.
