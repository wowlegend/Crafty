// devBridge.ts: what a play spec or a probe calls through window.__craftyTest to bring the running game to a known state. DEV only.
import { useGameStore } from '../store/useGameStore.jsx';
import { setActive, getInput } from '../input/inputState.ts';
import { mobsQuery } from '../ecs/world.ts';
import { worldNow } from '../game/worldClock.ts';
import { EVENTS, emit, type FriendNews } from '../game/eventBus.ts';
import { registerTestHook, installTestBridge } from './testBridge.ts';
import { loadedTrees } from '../world/loadedTrees.ts';
import { loadedCover } from '../world/loadedCover.ts';
import { COVER_KIND, PROP_STRIDE } from '../world/coverKinds.ts';
import { TREE_STRIDE } from '../world/treeKinds.ts';
import { requestGameLock } from '../input/pointerLock.ts';
import type { Tier } from '../render/tierGovernor.ts';

/** Register every hook and expose window.__craftyTest. */
export function installDevBridge() {
  // As the button on the title does it.
  registerTestHook('start', () => {
    setActive(true);
    requestGameLock(useGameStore.getState());
  });
  // Into play with no mouse lock, which a headless browser refuses, and without markGameStarted, whose lost lock opens Settings.
  registerTestHook('forcePlay', () => {
    setActive(true);
  });
  // What the player asks for now, a copy: an intent has no other trace, and one stuck down behind a panel would spend itself later.
  registerTestHook('readIntents', () => ({ ...getInput() }));
  // The live mobs, a copy.
  registerTestHook('readMobs', () => mobsQuery.entities.map((e) => ({
    id: e.id, type: e.type, role: e.role ?? null, remote: !!e.remote, health: e.health, passive: !!e.passive, mission: e.mission ?? null, x: e.position.x, y: e.position.y, z: e.position.z,
    knockback: !!e.knockback, windupUntil: e.windupUntil || 0, staggerUntil: e.staggerUntil || 0,
  })));
  // The world's clock (game/worldClock.ts), which a hold stops.
  registerTestHook('worldNow', () => worldNow());

  registerTestHook('readTrees', () => [...loadedTrees.chunks.values()].flatMap((t) => Array.from({ length: t.length / TREE_STRIDE }, (_, i) => [...t.slice(i * TREE_STRIDE, (i + 1) * TREE_STRIDE)])));
  // The boulders a pick can break (world/breakThings.ts): [x, y, z, scale].
  registerTestHook('readBoulders', () => [...loadedCover.chunks.values()].flatMap(({ props: { data, starts } }) => Array.from({ length: starts[COVER_KIND.boulderA + 1] - starts[COVER_KIND.boulderA] }, (_, i) => { const o = (starts[COVER_KIND.boulderA] + i) * PROP_STRIDE; return [...data.slice(o, o + 4)]; })).filter(([, , , scale]) => scale >= 0.7));
  // A creature has come, as the hunt says it.
  registerTestHook('friendNews', (news: FriendNews) => emit(EVENTS.friendNews, news));
  registerTestHook('setTimeOfDay', (t: number) => useGameStore.getState().setTimeOfDay(t));
  registerTestHook('setQualityTier', (tier: Tier) => useGameStore.getState().setQualityTier(tier));
  installTestBridge();
}
