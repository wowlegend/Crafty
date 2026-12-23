// rise.ts: whom the player felled gets up and fights for them a while (the rune Rise). It fights as the squad does and is none of
// it: it takes no place there, is in no save, and falls when its time is up.
import type { Ally, Mob } from '../ecs/entity.ts';
import { ecs } from '../ecs/world.ts';
import { canBind } from '../game/allegiance.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { worldNow } from '../game/worldClock.ts';
import { later, show } from './stage.ts';
import { sound } from './weight.ts';

/** The body lies this long before it gets up. */
const LIES_MS = 900;
const risen = new Set<Ally>(), lying = new Set<Mob>();
let minted = 0;
const at = (e: Ally) => ({ x: e.position.x, y: e.position.y - 0.45, z: e.position.z });

/** How many are up, or about to be. */
export const risenNow = () => risen.size + lying.size;
/** `e` gets up for `ms`. A captain or a guardian does not. */
export function rise(e: Mob, ms: number) {
  if (!canBind(e)) return;
  lying.add(e);
  const place = e.position.clone(), { type, maxHealth, damage } = e;
  later(LIES_MS, () => {
    if (!lying.delete(e)) return;
    const a: Ally = Object.assign(mobEntity(type, `risen_${++minted}`, place), { maxHealth, health: maxHealth, damage, isAlly: true as const, baseType: type, riseFor: worldNow() + ms });
    delete a.isMob;
    ecs.add(a);
    risen.add(a);
    show('ring', 'void', at(a), 620, 2.4);
    show('motes', 'void', a.position, 600, 1.4);
    sound('rune', a.position, 0.7, 30);
    later(ms, () => fall(a));
  });
}
function fall(a: Ally) {
  if (!risen.delete(a) || !ecs.has(a)) return;
  show('burst', 'void', a.position, 420, 1.4);
  ecs.remove(a);
}
export function dropRisen() { lying.clear(); for (const a of [...risen]) fall(a); }
