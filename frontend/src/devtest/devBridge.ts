// The DEV test bridge: the hooks a Playwright spec or a probe calls through window.__craftyTest to drive
// the running game into known states. App imports this module only in a DEV build (App.jsx), so production carries
// none of it.
import { addEffect } from '@react-three/fiber';
import type { Mesh, MeshStandardMaterial, Object3D } from 'three';
import type { EntityId, Mob } from '../ecs/entity.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { setActive, getInput } from '../input/inputState.ts';
import { ecs, mobsQuery, alliesQuery } from '../ecs/world.ts';
import { readSnareState } from '../game/snareChannel.ts';
import { getStance, readMoveTarget } from '../game/combatStance.ts';
import { readString } from '../game/meleeString.ts';
import { worldNow } from '../game/worldClock.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { registerTestHook, installTestBridge } from './testBridge.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { loadPanels } from '../ui/panels/lazyPanels.js';
import { requestGameLock } from '../input/pointerLock.ts';
import { setLookbookPassesOff } from '../render/lookbookState.js';
import type { Tier } from '../render/tierGovernor.ts';

/** Register every hook and expose window.__craftyTest. The two setters are App's panel flags, held in React state. */
export function installDevBridge({ setShowAchievements, setShowSpellUpgrades }: { setShowAchievements(show: boolean): void; setShowSpellUpgrades(show: boolean): void }) {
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
  // Every windup the bus delivers, stamped on the page clock: the night-voices E2E times a windup's voice against the
  // moment its windup started, which only the bus knows (a frame can be hundreds of ms on CI). The last 50; a copy.
  const windups: { at: number; type: string; id: EntityId | null; pos: number[] }[] = [];
  on(EVENTS.windupStart, (type, at, entity) => {
    windups.push({ at: performance.now(), type, id: entity?.id ?? null, pos: [...at] });
    if (windups.length > 50) windups.shift();
  });
  registerTestHook('readWindups', () => windups.map((w) => ({ ...w, pos: [...w.pos] })));
  // Read the live mobs (ECS authority, not the damped render group). The world-hitstop E2E needs to see
  // a knockback impulse HELD across a freeze and spent after it, and the ECS is otherwise unreachable
  // from a page. Read-only; a copy, so a spec cannot mutate an entity through it.
  // `y` for the mob-floor E2E (R7.1): a mob under a roof must stay on the ground, which only its y can show.
  // windupUntil / staggerUntil for the perfect-dodge E2E: the press is timed against the first, judged by the second.
  registerTestHook('readMobs', () => mobsQuery.entities.map((e) => ({
    id: e.id, type: e.type, role: e.role ?? null, remote: !!e.remote, health: e.health, passive: !!e.passive, x: e.position.x, y: e.position.y, z: e.position.z,
    knockback: !!e.knockback, windupUntil: e.windupUntil || 0, staggerUntil: e.staggerUntil || 0,
  })));
  // A mob's LIVE look, read from the materials mounted on the scene (the feedback-grammar E2E): the meshes whose world
  // position lies within 1.6 m across and 3 m up of the entity, so a spec clears other mobs first. `rim` and `outline`
  // are the first toon rim colour and the first drei hull colour (linear rgb), `hullPx` that hull's thickness and size,
  // `rimStrength` the weakest rim, `emissive` the brightest emitted toon emissive, `toon` and `hulls` the denominators.
  // Read-only.
  registerTestHook('readMobLook', (id: EntityId) => {
    const e = mobsQuery.entities.find((m) => m.id === id);
    const scene: Object3D | undefined = window.__threeScene;
    if (!e || !scene) return null;
    const out = {
      toon: 0, hulls: 0, rim: null as number[] | null, rimStrength: Infinity, outline: null as number[] | null, hullPx: null as number[] | null,
      emissive: 0, uFlash: 0, lastHit: e.lastHit || 0,
    };
    const at = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; } };
    scene.traverse((o) => {
      const m = (o as Mesh).material as MeshStandardMaterial;
      if (!o.isMesh || !m) return;
      o.updateWorldMatrix(true, false);
      const w = o.matrixWorld.elements;
      at.set(w[12], w[13], w[14]);
      if (Math.hypot(at.x - e.position.x, at.z - e.position.z) > 1.6 || at.y < e.position.y - 1 || at.y > e.position.y + 3) return;
      if (m.uniforms?.thickness) {
        out.hulls += 1;
        if (!out.outline) {
          out.outline = m.uniforms.color.value.toArray();
          // The hull's push in drawing-buffer pixels and the buffer size it divides by: a size of 0 sends it to infinity.
          out.hullPx = [m.uniforms.thickness.value, ...(m.uniforms.size?.value?.toArray?.() ?? [])];
        }
      } else if (m.userData?.rim) {
        out.toon += 1;
        if (!out.rim) out.rim = m.userData.rim.uRimColor.value.toArray();
        out.rimStrength = Math.min(out.rimStrength, m.userData.rim.uRimStrength.value);
        // The emitted light: the emissive colour's brightest channel times its intensity (three's default intensity is
        // 1 over a black emissive, which emits nothing).
        const em = m.emissive ? Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * (m.emissiveIntensity ?? 1) : 0;
        out.emissive = Math.max(out.emissive, em);
        out.uFlash = Math.max(out.uFlash, m.userData.rim.uFlash?.value || 0);
      }
    });
    return out;
  });
  // Draw a mob as the box body even where its type has an authored model (render/characterModels.js): a mob given a body
  // size of its own keeps the box, and this one is its type's own size, so the box is the type's box. The specs that read
  // the box look's hulls and rims (feedback-grammar) stage their mob with it. Returns whether the mob was found.
  registerTestHook('boxBody', (id: EntityId) => {
    const e = mobsQuery.entities.find((m) => m.id === id);
    if (!e || !MOB_TYPES[e.type]) return false;
    e.bodySize = [...MOB_TYPES[e.type].bodySize];
    return true;
  });
  // Turn a mob to face the game camera, then by `yawDeg`, and copy the pose on the next frame (snapSync), so a held
  // world shows it at a known angle (the feedback-grammar E2E shoots the edge head-on and turned). Returns its rotation.
  registerTestHook('faceMob', (id: EntityId, yawDeg = 0) => {
    const e = mobsQuery.entities.find((m) => m.id === id);
    const cam = useGameStore.getState().gameCamera;
    if (!e || !cam) return null;
    e.rotation = Math.atan2(cam.position.x - e.position.x, cam.position.z - e.position.z) + (yawDeg * Math.PI) / 180;
    e.snapSync = true;
    return e.rotation;
  });
  // Switch named post passes off (render/passesOff.js names; [] restores the chain): the
  // feedback-grammar E2E compares a hit's pixels with bloom off, so a white edge's halo cannot stand in for the lit band.
  registerTestHook('passesOff', (names: string[]) => { setLookbookPassesOff(new Set(names)); return [...names]; });
  // Hold a mob in contact: its hit stamp renewed every frame until `on` is false (the feedback-grammar E2E shoots the
  // flash). No damage, knockback or hitstop: only the stamp the look reads. The stamp is written at the START of each
  // render-loop frame (an R3F before-effect, ahead of every useFrame), so the look reads a stamp of this frame: a stamp
  // written after the loop is a frame old when the look reads it, and after a frame longer than a second (CI's
  // SwiftShader) it is spent (feedbackGrammar.js hitSequence), so that frame draws no flash.
  const held = new Set<Mob>();
  let stopStamping: (() => void) | null = null;
  registerTestHook('holdHit', (id: EntityId, on = true) => {
    const e = mobsQuery.entities.find((m) => m.id === id);
    if (!e) return false;
    if (!on) held.delete(e);
    else held.add(e);
    if (held.size && !stopStamping) {
      stopStamping = addEffect(() => { const t = performance.now(); for (const m of held) m.lastHit = t; });
    } else if (!held.size && stopStamping) {
      stopStamping();
      stopStamping = null;
    }
    if (on) e.lastHit = performance.now();
    return true;
  });
  // The squad, for the ember E2E: a bind is seen as a mob joining it, a fuse as a pair leaving it for one hybrid.
  registerTestHook('readAllies', () => alliesQuery.entities.map((e) => ({
    id: e.id, type: e.type, baseType: e.baseType || null, hybridId: e.hybridId || null, x: e.position.x, z: e.position.z,
  })));
  // The snare tether's channel state, which a fuse channel writes too (its thread drawn from the pair's first ally):
  // the ember E2E sees a fuse channel running before it moves the squad around it. A copy of the scalar fields.
  registerTestHook('readSnareState', () => {
    const s = readSnareState();
    return { channeling: s.channeling, targetId: s.targetId, progress: s.progress };
  });
  // The combat stance (game/combatStance.js) and the controller's own move-target record, for the combat-stance E2E.
  // The stance records the threat's and the player's positions as it read them, before deriving `away`, so the spec
  // rebuilds the direction itself and judges the command against literal caps. Read-only copies; DEV-only.
  registerTestHook('readStance', () => ({ ...getStance() }));
  registerTestHook('readMoveTarget', () => ({ ...readMoveTarget() }));
  // The light string (game/meleeString.js), for the melee-string and combat-touch E2Es: they judge a buffered fire by
  // its state (lastSwingAt / lastSwingStep), not by a delay, and a dodge by its own stamp (cancelAt). A read-only copy.
  registerTestHook('readString', () => ({ ...readString() }));
  // PLANT a windup on a live mob, due `dueMs` from now on the WORLD clock — for the perfect-dodge E2E, which must
  // press INTO a windup's last 220 ms. A natural windup is 380 ms; a loaded CI runner draws a frame every few
  // hundred, so a windup there is visible for one frame or none and a press cannot be timed into it. The spec
  // freezes the world and plants the state the
  // worker itself would hold mid-windup — aggro, off cooldown, winding up — every field of which rides the payload
  // back to the worker (game/mobStateSync.js), so the worker strikes when it expires unless something stops it.
  // Returns the due read back, not the one asked for. DEV-only like the whole bridge.
  registerTestHook('plantWindup', (id: EntityId, dueMs: number) => {
    const e = mobsQuery.entities.find((m) => m.id === id);
    if (!e || !(e.health > 0)) return null;
    const wnow = worldNow();
    e.isAggro = true;
    e.lastAttackTime = 0;
    e.staggerUntil = 0;
    e.windupUntil = wnow + dueMs;
    return e.windupUntil - wnow;
  });
  // The XP orbs a kill scatters: the world-hitstop E2E needs a second world consumer, one not opted in to the freeze
  // by name, to see it reach every system that steps on world time. `age` is the orb's own clock; it advances only when
  // XPOrbSystem steps it. Read-only copy.
  registerTestHook('readOrbs', () => ecs.entities.filter((e) => e.isXPOrb).map((e) => ({ id: e.id, age: e.age })));
  // The WORLD clock (game/worldClock.js, R2.7): the world-hitstop E2E proves it holds through a freeze in the
  // running game — the ticker mounted and ordered — which no unit test can see. Read-only.
  registerTestHook('worldNow', () => worldNow());
  // `setTimeOfDay` writes the same `isDay` state the day/night cycle reads.
  registerTestHook('setTimeOfDay', (t: number) => useGameStore.getState().setTimeOfDay(t));
  // `setWeatherMoodBoost(n)` pins the storm overlay's input: the live weather writes it as it changes
  // (render/WeatherSystem.jsx), so a spec reading the sky pins it first. It reads back what the store now holds.
  registerTestHook('setWeatherMoodBoost', (n: number) => {
    useGameStore.getState().setWeatherMoodBoost(n);
    return useGameStore.getState().weatherMoodBoost;
  });
  registerTestHook('setQualityTier', (tier: Tier) => useGameStore.getState().setQualityTier(tier));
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
