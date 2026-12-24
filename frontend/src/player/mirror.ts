// mirror.ts: what the player's frame tells the screen, about seven times a second: the snare's rest for its button, whoever is looked at
// for the bar over them, and what a click would do now for the crosshair.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { swingOrigin } from '../combat/swingOrigin.ts';
import type { Mob } from '../ecs/entity.ts';
import { playerFight } from '../fight/playerFight.ts';
import { snareTakes } from '../game/allegiance.ts';
import { snareRest } from '../game/soulbind.ts';
import { stance } from '../game/stanceState.ts';
import { aimContext, aimedMobs } from '../input/aimContext.ts';
import { isInputLive } from '../input/inputLive.ts';
import { minHand } from '../input/inHand.ts';
import { getInput } from '../input/inputState.ts';
import { reticleState, setReticle } from '../input/reticle.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Frame, Self } from './self.ts';

const EVERY_S = 0.15;

export function mirror(p: Self, f: Frame) {
  const now = f.state.clock.elapsedTime;
  if (now - p.mirroredAt <= EVERY_S) return;
  p.mirroredAt = now;
  useGameStore.getState().setAbilityCooldowns({ snare: snareRest(p.soulbind, f.verbNow) });

  // The very aim a click has (input/aimContext.ts), and the nearest in it.
  const way = new THREE.Vector3();
  p.camera.getWorldDirection(way);
  const from = swingOrigin(f.at, new THREE.Vector3());
  let aimed: Mob | null = null, dist = Infinity;
  for (const m of aimedMobs(GameMethods, from, way)) {
    if (!m || m.health <= 0) continue;
    const d = from.distanceTo(m.position);
    if (d < dist) { dist = d; aimed = m; }
  }
  // A new player's first fight has one foe to look for, and a boar in the grass is not it.
  if (aimed?.passive && useGameStore.getState().coach) aimed = null;
  useGameStore.getState().setTargetEntity(aimed
    ? { id: aimed.id, type: aimed.type, npcName: aimed.npcName, nameKey: aimed.nameKey, role: aimed.role, health: aimed.health, maxHealth: aimed.maxHealth, isAlly: !!aimed.isAlly, binds: useGameStore.getState().binds > 0 && snareTakes(aimed), great: !!aimed.great, trait: aimed.trait ?? null, affix: aimed.affix }
    : null);

  minHand(f.at, stance.engaged);
  const store = useGameStore.getState();
  setReticle(isInputLive(store, getInput().active)
    ? reticleState(aimContext({ camera: p.camera, body: f.body, store, methods: GameMethods, now: performance.now(), forcePlace: getInput().forcePlace, fighting: (floor) => playerFight.foes.fights(floor) }).ctx)
    : 'none');
}
