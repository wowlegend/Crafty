import { it, expect } from 'vitest';
import { HUB_NPCS, makeNpcEntity } from '../../src/world/npcSpawn.js';
import { ecs } from '../../src/ecs/world.js';
import { talkToNearest } from '../../src/input/talk.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

// Every neighbour at the Hearth does a thing of their own when talked to: the roster is data and the talk verb (input/talk.ts) goes by the role, so one with
// no branch there would open the trader's shop.
it('each neighbour answers in their own way, and stands at their post', () => {
  const outcomes = {};
  for (const n of HUB_NPCS) {
    for (const e of [...ecs.entities]) ecs.remove(e);
    const e = ecs.add(makeNpcEntity(n, `npc-${n.role}`, 20));
    expect([e.isStatic, e.isNPC, e.speed, e.damage]).toEqual([true, true, 0, 0]);
    useGameStore.setState({ gameCamera: { position: { x: e.position.x + 1, y: 21.6, z: e.position.z } } });
    outcomes[n.role] = talkToNearest(useGameStore.getState());
    useGameStore.setState({ showForge: false, showTradingInterface: false });
  }
  for (const e of [...ecs.entities]) ecs.remove(e);
  expect(outcomes).toEqual({ merchant: 'trade', smith: 'forge', guide: 'hint', healer: 'heal' });
});
