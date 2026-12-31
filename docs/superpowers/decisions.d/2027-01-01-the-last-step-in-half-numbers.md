# The last step of a picture in half precision (2027-01-01)

Every picture ends in the temporal filter (`render/taauTiles.ts`), 2.5 ms of a phone's crowded night. An Apple card holds and works numbers of sixteen bits in half the room, and the filter's
colours need no more: the picture they come from is of sixteen bits already.

- Colours are `f16` where the card says it has them (`shader-f16`; three asks for all a card has), and `f32` where not. Places, depths and the last blend with the past stay in `f32`: a rounding there would
  add up from picture to picture.
- A colour is weighed by how far it is from the one in the middle, so near shades are told apart.
- Held against the old step on the same made picture (grass, a sun, half of it still and half moving): no point of 648,000 differs by a step of 255; the mean is 0.0085 of a step, the worst 0.34.
- What it saves is to be timed on the Mac before it lands.
