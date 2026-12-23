# Carved statues stand as landmarks

Seven stone shapes, each made from one sentence (a picture, then a closed shape from the picture), replace or join the scripted landmarks: the
kneeling knight is the `guardian`, the sleeping face the `head`; lions keep the `gate` and the temple's steps; and four
small ruins are new: `king` (one also lies over the Sunken Bell), `spirit` in the woods, `owl`, and `skull` round the
Blight Heart.

- They go through `scripts/art/build-landmark.py` like every other: one mesh near, one of 460 to 1,700 triangles far, one of 700 for the
  walls, on the one shared material. A landmark costs the same draw as before; the knight is lighter than what it replaced.
- `placekit.py carved` thins a shape and keeps the fine one's normals and its dark hollows, so a third of the triangles look the same.
- The sources are `scripts/art/shapes/*.npz` (1.1 MB, positions in tenths of a millimetre), so the models rebuild from the repo alone.
- Which small ruin stands where changed in worlds already begun. Their places did not.
