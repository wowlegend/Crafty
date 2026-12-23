# The sky is marched, and the weather has a plan (23 Dec 2026)

- **Clouds** are a raymarched volume drawn a few columns a frame into a picture of the whole sky, which the dome reads
  with two texture reads. Marching them on screen would cost several times the budget; billboards would not give the sun's
  light through them. The land's cloud shadow reads the same field (`render/cloudFieldNode.js`), so it lies under its cloud.
- **The picture holds light, not colour**, so the hour can turn without marching again (`render/skyPalette.js` colours it).
- **Weather follows world time and the seed** (`game/weather.js`), in place of a storm every 90 seconds of wall time. A
  world's first day is fair, so the First Night is clear; the second brings a thunderstorm with a rainbow behind it.
- **WebGPU only.** WebGL keeps its painted dome and a plain fall of rain or snow.
