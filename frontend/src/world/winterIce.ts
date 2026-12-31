// winterIce.ts: under the long winter (law.ts) all the water bears whoever comes to it from above. The player's own floor there is LawFloor.tsx; monsters, pets, creatures and
// whatever is thrown ask for theirs here (Terrain.tsx), and so does everybody who would swim.
import { lawHere, surfaceBlockUnderfoot } from './climate.ts';
import { ICE_FACE } from './frozenBays.ts';

/** Whether ice holds up feet at `feet` over (x, z): not those that have got under it. */
export const iceBears = (x: number, z: number, feet: number) => lawHere() === 'winter' && feet > ICE_FACE - 1.2 && surfaceBlockUnderfoot(x, z).isWater;
/** `floor`, or the ice over it. */
export const overIce = <T extends number | null>(floor: T, x: number, z: number, feet: number): T | number => (floor !== null && floor < ICE_FACE && iceBears(x, z, feet) ? ICE_FACE : floor);
