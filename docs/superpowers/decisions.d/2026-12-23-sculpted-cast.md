# 2026-12-23: the cast is sculpted, not stacked from boxes

The hub's four neighbours, the settlers, the Husk, the Bonepicker, the Ember Husk and the Moss Brute are now one skin each,
carved as a signed distance field in Python and meshed by our own bench, `frontend/scripts/art/sculpt/` (its README holds
the look and the file contract). The old builder joined bevelled blocks, and blocks at the joints were the reason every
creature read as a toy: nothing bent, and there was no face to read from across a field.

**Why code and not a shape generator.** The generators give one fused lump with no parts, no clean face and no two alike in
style; a field gives smooth joins, exact control of the silhouette and the same hand across the whole cast, for nothing.

**How they move.** `render/characterInstance.js` blends idle, walk and run by the speed the body really covers, on one
shared stride, so feet hold the ground; combat clips crossfade over them; heads follow the player; hair, cloth and vines
hang on springs (`render/springBones.js`). A death is a fall and then the dissolve, so the corpse stays 1.6 s.

**The hub's day.** The neighbours circled their posts without stopping, so nobody was ever at work. Now they work most of a
58 s round, take one lap, and stop and turn when the player is within 4 m.

**The toon ramp** is a soft band, not three hard steps: hard steps drew contour lines across a rounded cheek. The mobs'
ink is 2.8 px, not 5, because a carved edge needs less help than a box.

`build-character.py` still builds the Duskhound, the ox and the boar until they are carved too.
