// strikes.ts: what each kind of thing strikes the ground with as it comes down.
import type { LootDrop } from '../ecs/entity.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { lookOfItem } from './look.ts';

const METAL = /iron|crown|lodestone|anklet|bell|blade|last word|cup/i, GLASS = /diamond|emerald|potion|pearl|shard|glass|star|winter/i, BONE = /bone|fang|arrow|scale/i;
const STRIKES = { metal: ['clang', 1.7], glass: ['blockPlace:glass', 1.25], bone: ['blockPlace:wood', 1.3], soft: ['land:grass', 1.1] } as const;
/** `drop` came down: what it is made of is heard, and over that the light that stands up from a rare one, deeper the rarer it is. */
export function landVoice({ item, position: { x, y, z } }: LootDrop) {
  const play = useGameStore.getState().playSpatialSound, [voice, rate] = STRIKES[METAL.test(item) ? 'metal' : GLASS.test(item) ? 'glass' : BONE.test(item) ? 'bone' : 'soft'], { beam } = lookOfItem(item);
  play?.(voice, [x, y, z], rate, 12);
  if (beam) play?.('rareDrop', [x, y, z], 1.16 - beam * 0.026, 24 + beam * 4, false);
}
