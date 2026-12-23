// The DEV test bridge: the hooks a Playwright spec or a probe calls through window.__craftyTest to drive
// the running game into known states. App imports this module only in a DEV build (App.jsx), so production carries
// none of it.
import { useGameStore } from '../store/useGameStore';
import { setActive, getInput } from '../input/inputState';
import { mobsQuery } from '../ecs/world';
import { readString } from '../game/meleeString.js';
import { worldNow } from '../game/worldClock.js';
import { registerTestHook, installTestBridge } from './testBridge.js';
import { loadPanels } from '../ui/panels/lazyPanels.js';
import { requestGameLock } from '../input/pointerLock.js';

/** Register every hook and expose window.__craftyTest. The two setters are App's panel flags, held in React state. */
export function installDevBridge({ setShowAchievements, setShowSpellUpgrades }) {
  // `start` mirrors the "Start Adventure" button (MenuSystem): flip the menu
  // gate via the optimistic setActive writer (the active SoT), then best-effort
  // pointer lock (Components.jsx's listener is the authoritative active writer).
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
    id: e.id, type: e.type, role: e.role ?? null, remote: !!e.remote, health: e.health, passive: !!e.passive, x: e.position.x, y: e.position.y, z: e.position.z,
    knockback: !!e.knockback, windupUntil: e.windupUntil || 0, staggerUntil: e.staggerUntil || 0,
  })));
  // The light string (game/meleeString.js): a spec judges a buffered fire by its state (lastSwingAt / lastSwingStep), not
  // by a delay. A copy.
  registerTestHook('readString', () => ({ ...readString() }));
  // The world's clock (game/worldClock.js), which a hold stops.
  registerTestHook('worldNow', () => worldNow());
  // `setTimeOfDay` writes the same `isDay` state the day/night cycle reads.
  registerTestHook('setTimeOfDay', (t) => useGameStore.getState().setTimeOfDay(t));
  registerTestHook('setQualityTier', (tier) => useGameStore.getState().setQualityTier(tier));
  // Open a modal (inventory, the Forge). The panels are a lazy chunk, so this WAITS for it first (page.evaluate awaits the
  // promise): a shot must never be of the empty Suspense frame.
  registerTestHook('openModal', async (which = 'inventory') => {
    await loadPanels();
    const store = useGameStore.getState();
    if (which === 'inventory') store.setShowInventory(true);
    else if (which === 'forge') store.setShowForge(true);
    else if (which === 'settings') store.setShowSettings(true);
    else if (which === 'credits') store.setShowCredits(true);
    // The Talents page: showSpellUpgrades is App's own state, not the store's, so its setter is handed in.
    else if (which === 'spellUpgrades') { store.setShowInventory?.(false); setShowAchievements?.(false); setShowSpellUpgrades(true); }
  });
  installTestBridge();
}
