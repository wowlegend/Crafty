# 2026-12-23: the ground cover

The per-chunk grass clumps are replaced by one field: the terrain worker gives each chunk a tile (ground height, normal, grass
height and density, blade colour, land colour), the tiles sit in four small wrapped textures, and instanced patches of blades
place, grow, bend and colour themselves from them in the vertex stage. Nothing walks blades on the CPU, and a dug or built
column loses its grass through the same tile. Flowers, ferns, bushes, stones and the rest are placed by the worker from a hash
of the column and modelled in code (render/coverModels.js), two instanced meshes a kind.

A cactus is still its column of cells to collision, digging and drops; only its look is a model, as with trees. Bigger boulders,
logs and stumps join the chunk's tree collider, and keep 14 m from the Hearth's stone so the siege's marchers have open ground.

Colours come from soft biome shares, not the block's biome id, so grass drifts from one biome into the next. WebGL keeps the
plain clumps and plain models.
