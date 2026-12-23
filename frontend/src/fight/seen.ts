// seen.ts: the drawn body of a monster, for what has to know where its hand is: the glint before a blow.
import type { Object3D } from 'three';
import type { Mob } from '../ecs/entity.ts';

const bodies = new WeakMap<Partial<Omit<Mob, 'id'>>, { root: Object3D; blow(): string | null }>();
/** `blow` names the clip it swings by now, if it does. */
export const showsAs = (e: Partial<Omit<Mob, 'id'>>, root: Object3D, blow: () => string | null) => { bodies.set(e, { root, blow }); };
export const drawnBody = (e: Mob) => bodies.get(e);
