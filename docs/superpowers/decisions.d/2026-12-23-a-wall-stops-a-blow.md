# A wall stops a blow, whoever strikes

A sealed hut protected nobody: monsters struck the player through its wall, and the player cut down the siege through it.
Arrows had been stopped long before; blows were left.

One rule now answers for both sides, `combat/blowPath.ts`: a blow lands when a straight line runs between the two bodies
clear of the ground, at the shoulder (1.5 m) or the hip, down the middle or 0.3 m to either side. So two blocks of wall
stop it and one does not, steps, slopes and ledges are no wall, and a body half out from a corner can be hit. The AI bridge
asks it for each monster near its prey and sends the answer (`walled`); the swing's cone, the spear's line, the hammer's
ring, thrown axes, the wave of light and chain lightning ask it too, and so do the snare and the crosshair, which read the
same cone.

It reads the ground index the monsters walk by, whole columns at a time, so it costs a few microseconds and no ray. The
worker's own 9 x 9 grid would have done for flat walls, but it knows nothing of a roof between two bodies.

Everfrost's freeze and a shattered monster's shards still pass walls: they are cold and splinters, not a blow, and what is
frozen behind a wall cannot be struck there.

A spell in flight asks it for whoever stands near its path, and a thrown block ends at the ground it meets. A mission's
shut gate or door fills its cells in the same index while it is shut (`missions/ShutDoor.tsx`), so a monster stops at it
and no blow passes it; the cells go when it opens.
