// The DEV test bridge: the hooks a Playwright spec or a probe calls through window.__craftyTest to drive
// the running game into known states. App imports this module only in a DEV build (App.jsx), so production carries
// none of it.
import { useGameStore } from '../store/useGameStore.jsx';
import { setActive, getInput } from '../input/inputState.ts';
import { mobsQuery } from '../ecs/world.ts';
import { readString } from '../game/meleeString.ts';
import { worldNow } from '../game/worldClock.ts';
import { registerTestHook, installTestBridge } from './testBridge.ts';
import { loadedTrees } from '../world/loadedTrees.ts';
import { loadedCover } from '../world/loadedCover.ts';
import { COVER_KIND, PROP_STRIDE } from '../world/coverKinds.ts';
import { TREE_STRIDE } from '../world/treeKinds.ts';
import { requestGameLock } from '../input/pointerLock.ts';
import type { Tier } from '../render/tierGovernor.ts';

/** Register every hook and expose window.__craftyTest. */
export function installDevBridge() {
  // `start` mirrors the "Start Adventure" button (MenuSystem): flip the menu
  // gate via the optimistic setActive writer (the active SoT), then best-effort
  // pointer lock (player/keys.ts's listener is the authoritative active writer).
  registerTestHook('start', () => {
    setActive(true);
    requestGameLock(useGameStore.getState());
  });
  // `forcePlay` is the deterministic, headless-safe play-entry for E2E: it flips ONLY the
  // active gate (the menu hides on active; the in-game HUD mounts on active+alive+worldBuilt)
  // WITHOUT requestPointerLock (whose headless rejection resets active) and WITHOUT
  // markGameStarted (which would arm the ESC-unlock->Settings path and cover the HUD).
  registerTestHook('forcePlay', () => {
    setActive(true);
  });
  // Read the live intent map. Held-key intents are the one part of the input path with no store
  // mirror, so a latched intent — a Shift pressed with a panel open that spends itself as a roll the
  // moment lock returns — was unobservable from any test. Read-only; DEV-only like the whole bridge.
  registerTestHook('readIntents', () => ({ ...getInput() }));
  // The live mobs from the ECS, not the damped render group. A copy, so a spec cannot change one through it.
  registerTestHook('readMobs', () => mobsQuery.entities.map((e) => ({
    id: e.id, type: e.type, role: e.role ?? null, remote: !!e.remote, health: e.health, passive: !!e.passive, mission: e.mission ?? null, x: e.position.x, y: e.position.y, z: e.position.z,
    knockback: !!e.knockback, windupUntil: e.windupUntil || 0, staggerUntil: e.staggerUntil || 0,
  })));
  // The light string (game/meleeString.js): a spec judges a buffered fire by its state (lastSwingAt / lastSwingStep), not
  // by a delay. A copy.
  registerTestHook('readString', () => ({ ...readString() }));
  // The world's clock (game/worldClock.js), which a hold stops.
  registerTestHook('worldNow', () => worldNow());

  registerTestHook('readTrees', () => [...loadedTrees.chunks.values()].flatMap((t) => Array.from({ length: t.length / TREE_STRIDE }, (_, i) => [...t.slice(i * TREE_STRIDE, (i + 1) * TREE_STRIDE)])));
  // The boulders a pick can break (world/breakThings.ts): [x, y, z, scale].
  registerTestHook('readBoulders', () => [...loadedCover.chunks.values()].flatMap(({ props: { data, starts } }) => Array.from({ length: starts[COVER_KIND.boulderA + 1] - starts[COVER_KIND.boulderA] }, (_, i) => { const o = (starts[COVER_KIND.boulderA] + i) * PROP_STRIDE; return [...data.slice(o, o + 4)]; })).filter(([, , , scale]) => scale >= 0.7));
  // `setTimeOfDay` writes the same `isDay` state the day/night cycle reads.
  registerTestHook('setTimeOfDay', (t: number) => useGameStore.getState().setTimeOfDay(t));
  registerTestHook('setQualityTier', (tier: Tier) => useGameStore.getState().setQualityTier(tier));
  installTestBridge();
}
