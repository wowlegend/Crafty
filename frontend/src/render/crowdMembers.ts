// crowdMembers.ts — the bodies that may be drawn as one crowd (crowd.ts, which only the WebGPU canvas loads). A body joins
// with the skinned mesh it would draw; the mesh stays in the scene with its material, which the fight goes on writing to.
import type { Object3D, Sphere, SkinnedMesh } from 'three';

export interface CrowdMember {
  mesh: SkinnedMesh;
  /** Where it stands: the group its mesh hangs in with no place of its own. */
  root: Object3D;
  /** What holds all of it, in its own space. */
  sphere: Sphere;
  /** The glTF's material, whose maps it wears: bodies with the same one and the same shape are drawn at once. */
  like: object;
  /** What its cloth is dyed (ownLook.ts): 0, or nothing said, as it was painted; under 0, how far every colour of it is turned, radians (game/starlit.ts). */
  dye?: number;
  /** Its bones are looked after while it is in view: called when it, or its shadow, is. */
  seen(): void;
}

export const crowdMembers = new Set<CrowdMember>();
/** Lets `m` be drawn with the crowd until the function it answers with is called. */
export function joinCrowd(m: CrowdMember) {
  crowdMembers.add(m);
  return () => { crowdMembers.delete(m); };
}
