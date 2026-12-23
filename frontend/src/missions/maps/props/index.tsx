// props/index.tsx: everything the Three Maps mission stands in the world, as models and nothing else: no story, and no store but the hour.
// Each is drawn about its own foot, with its front along -z; whoever uses it places and turns the group round it. Their models
// are scripts/art/maps/'s, in the ship's own material (parts.ts).

/** The tavern at the cove, on its 12 m of level ground, with its own colliders. `night` 0 to 1 lights its windows; left out, the hour does. */
export { Tavern } from './Tavern.tsx';
/** The old captain. `talking` while he speaks. He turns nothing but his head himself: whoever places him turns him. */
export { OldCaptain } from './OldCaptain.tsx';
/** The wreck on Wrecker's Isle, on her side, with her own colliders. `open` false: her hull is whole. True: blasted, with a way in. */
export { Wreck } from './Wreck.tsx';
/** The chests: `open` lifts the lid. The strongbox is empty; the treasure and the hoards come with their gold. */
export { HoardChest, Strongbox, TreasureChest } from './Chests.tsx';
/** The stone gate in Skull Rock's jaw, `wide` metres across: shut it is solid, open it has sunk into the ground. */
export { JawGate } from './JawGate.tsx';
/** A great iron fire basket for one of the skull's eyes: `lit`, and `gold` when both are. */
export { EyeFire } from './EyeFire.tsx';
/** One torn piece of the map, turning in the air (0, 1 or 2), and the stoppered bottle that the last of them comes in. */
export { Bottle, MapPiece } from './MapPiece.tsx';
/** The X on the ground, about 4 m across, and the hole dug in it: `dug` 0 to 1. */
export { TreasureX } from './TreasureX.tsx';
/** The bank of fog round the treasure island: a ring `r` metres in radius, standing on the water. `thick` 1 to 0 as it lifts. */
export { FogBank } from './FogBank.tsx';
export { preloadParts } from './parts.ts';
