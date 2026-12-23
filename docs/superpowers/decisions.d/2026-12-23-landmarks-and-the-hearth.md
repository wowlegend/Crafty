# Landmarks and the Hearth are places with a history

**Decided.** Two peoples built what stands in the world, and every built object answers to one of them.
- **The First Kindlers**, long gone: pale round stone that always cups a light (horns, rings, cupped hands), marked with
  an ember spiral that glows after dark. A sleeping light burns cold blue; a relit one burns ember.
- **The Hearth-keepers**, living: river stone, chunky timber, plaster, thatch and clay shingle, roofs that sag at the
  ridge and lift at the ends like hands round a flame, ember cloth, teal paint, a lantern at every door.
- Black glass belongs to the Blight alone.

**How.** `world/landmarkDesigns.js` is the one table of designs and the way to place one (`placeLandmark`).
`scripts/art/build-landmark.py` and `build-building.py` make the models on `placekit.py`. The land is levelled under a
landmark in the height field itself (`world/landmarkGrade.js`), so the ground, the walls and the far view agree.

**Buildings are solid now**, which they were not: a body walks round them. So people keep to a small circle at their post,
and a siege's marchers follow a flow field to the fire (`world/villageWays.js`) in place of a straight line.

**Given up.** The village is a fixed set piece, one merged mesh with its lantern light baked in: moving a house means
editing `world/hubLayout.js`, not play. Old saves may find a landmark's ground a little higher or lower than before.
