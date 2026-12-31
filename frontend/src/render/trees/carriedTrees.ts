// Trees that stand on something that moves, a beast's back: told by who draws the beast (world/isleback.ts) to who draws the trees (render/TreeField.tsx),
// which stands them anew each frame where it has gone. They cast no shadow: the sun's maps are drawn too seldom for ground that swims off under them.
import { Matrix4, Vector3, Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { uniform, vec3, step } from 'three/tsl';

/** Where one stands in its bearer's own space, metres, how tall it is, how far it is turned, and the shape it has (growTree.ts), by kind and variant. */
export interface CarriedTree { x: number; y: number; z: number; tall: number; yaw: number; shape: `${string}-${number}`; /** Its own lot, 0 to 1. */ lot: number }
export const carriedTrees = {
  list: [] as readonly CarriedTree[], version: 0,
  /** Whether they are to be seen, and whether they are: until then their bearer keeps what it wore. */
  wanted: false, drawn: false,
  /** The bearer's place, and how far it went since the last picture. */
  at: new Matrix4(), went: new Vector3(),
  /** The bearer takes its step of this frame, if it has not. */
  step: null as ((now: number, dt: number) => void) | null,
};

/** Trees that stand on rock in the sky (missions/lanterns/), each in the world, and still. */
export const aloftTrees = { list: [] as readonly CarriedTree[], version: 0 };

/** A tree that is carried has this much added to its lot: whoever asks where it was a picture ago adds its bearer's way. */
export const CARRIED = 1;
const went = uniform(new Vector4()).onFrameUpdate((_, u) => { const { x, y, z } = carriedTrees.went; u.value.set(x, y, z, 0); });
/** How far a tree of this lot was carried since the last picture. */
export const carriedBy = (lot: Node<'float'>) => vec3(went.xyz).mul(step(CARRIED, lot));
