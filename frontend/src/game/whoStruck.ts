// whoStruck.ts: whose blow a wound of the player's was, by the key it comes under (store/hero.ts damagePlayer): a monster's own hand is `mob:7`
// (game/mobDamage.ts), its stomp, what it throws and the fire that leaves are `slam:7`, `lob:7` and `fire:7:0` (game/mobHazards.ts), and a guardian's
// wave `wave:7`. The dragon's go by their names (dragon/deeds.ts, shots.tsx, Lava.tsx). Null where nobody did: a fall, a vent, a rolling stone.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { bossCombat, type BossCombat } from './bossCombat.ts';

const DRAGONS = /^(Shadow Dragon|Dragon Fireball|Burning Lava|breath )/;
export function whoStruck(key: string): Mob | BossCombat | null {
  const id = /^(?:mob|slam|lob|fire|line|wave):([^:]+)/.exec(key)?.[1];
  if (id) return mobsQuery.entities.find((m) => String(m.id) === id) ?? null;
  return DRAGONS.test(key) && bossCombat.active ? bossCombat : null;
}
