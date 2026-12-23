# The Shadow Dragon has a sculpted body (2026-12-23)

The new fight brings the dragon within a metre of the camera, where bevelled blocks read as blobs. It is now modelled in
`scripts/art/sculpt/cast/dragon.py` like the rest of the cast: scales, belly plates, horns and teeth in baked maps, wings of
skin hung between jointed fingers, 48 joints. Its clip names and lengths are the old ones, so the fight did not change.

- **What burns inside it is a mesh of its own**: the eyes, the throat and the light between its plates climb to the danger red
  as a windup closes, so a tell reads from the front, the side and below.
- **A held clip is laid over the loop by hand** and not by a second mixer: it takes its bones over a few frames and gives them
  back, where a gliding dragon used to jump to the windup's first pose.
- Until it has loaded only its eyes hang in the dark. The box dragon is for a load that failed.
- The old generator (`build-dragon.py`) is gone. Every colour is at the top of the cast file.
