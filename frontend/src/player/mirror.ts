// mirror.ts: what the player's frame tells the screen, about seven times a second: the snare's rest for its button, how long a Heart stays
// awake for the fire, whoever is looked at for the bar over them, and what a click would do now for the crosshair.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { swingOrigin } from '../combat/swingOrigin.ts';
import type { Mob } from '../ecs/entity.ts';
import { greatNear } from '../fight/greatFoes.ts';
import { playerFight } from '../fight/playerFight.ts';
import { snareRest } from '../game/soulbind.ts';
import { stance } from '../game/stanceState.ts';
import { aimContext, aimedMobs } from '../input/aimContext.ts';
import { isInputLive } from '../input/inputLive.ts';
import { minHand } from '../input/inHand.ts';
import { getInput } from '../input/inputState.ts';
import { reticleState, setReticle } from '../input/reticle.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { beastLeft } from './roar.ts';
import type { Frame, Self } from './self.ts';
import { takeable } from './snare.ts';

const EVERY_S = 0.15;

export function mirror(p: Self, f: Frame) {
  const now = f.state.clock.elapsedTime;
  if (now - p.mirroredAt <= EVERY_S) return;
  p.mirroredAt = now;
  useGameStore.getState().setAbilityCooldowns({ snare: snareRest(p.soulbind, f.verbNow) });
  const s = useGameStore.getState(), left = s.beastFormActive ? beastLeft(p, f) : GameMethods.powers?.left() ?? null, heartLeft = left && Math.round(Math.min(1, Math.max(0, left)) * 100) / 100;
  if (heartLeft !== s.heartLeft) useGameStore.setState({ heartLeft });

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
  // A blow goes at whom it is for, under the sight or beside it: with nobody there the bar is of the one who is fought.
  const { foes } = playerFight, fought = !aimed && playerFight.ready && foes.opponent() ? foes.focus() : null, taken = takeable(p, f);
  // Whoever the binding would take now comes before anybody: it lies there for seconds only.
  const shown = taken ?? aimed ?? (fought && foes.all.get(fought.id as number)?.e) ?? null;
  useGameStore.getState().setTargetEntity(shown
    ? { id: shown.id, type: shown.type, npcName: shown.npcName, nameKey: shown.nameKey, role: shown.role, health: shown.health, maxHealth: shown.maxHealth, isAlly: !!shown.isAlly, binds: !!taken, great: !!shown.great && (!!shown.missionSleeps || shown === greatNear()), trait: shown.trait ?? null, affix: shown.affix }
    : null);

  minHand(f.at, stance.engaged);
  const store = useGameStore.getState();
  setReticle(isInputLive(store, getInput().active)
    ? reticleState(aimContext({ camera: p.camera, body: f.body, store, methods: GameMethods, now: performance.now(), forcePlace: getInput().forcePlace, fighting: (floor) => playerFight.foes.fights(floor) }).ctx)
    : 'none');
}
