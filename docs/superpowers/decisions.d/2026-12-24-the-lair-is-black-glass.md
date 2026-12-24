# The Shadow Dragon's lair is black glass, made in the browser

The last fight stood on plain snow between smooth black cones with orange strips. Now it is a crown of volcanic glass broken into sharp faces, with
burning cracks, round a floor of cooled lava that has split over what still burns; ribs, chains, burnt trees and the heart over it are made anew.

- **Nothing solid moved.** The walls are still `landmark-lair.glb`'s. `render/lair/` puts every blade where `scripts/art/build-landmark.py` did, by the
  same dice (`shards.ts` `rnd` is `placekit.py`'s, and a test holds it to that).
- **Nothing is downloaded.** Shapes and pictures are worked out in a worker (about three seconds) when somebody first comes within 320 m, and let go of
  past 640 m. Until then, and from afar, the old model stands there.
- **The cracks are distances, not drawings** (`fields.ts`): how far each point is from the nearest crack. An edge stays sharp at any distance from
  a small picture, and the glow round a crack is the same number read again.
- **The glass mirrors the hour's own sky** (`skyGradientNode`) and no picture of it, so it is right under the dragon's sky and at noon alike.
- The cracks burn least in the middle, where the dragon's warnings are drawn on the floor in much the same red.
- The floor is drawn after the sky and before the land. At the sky's own place in the order it was drawn over by it from some sides, and stood black.
- No plant grows on the floor (`landmarkFloors`).
