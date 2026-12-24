// dodge.ts: the roll. It answers the hands, so its cooldown runs on the frame's clock through a hitstop or a slow motion, where the
// roar's and the snare's run on the world's: a dodge pressed inside a freeze (a perfect dodge's own, the dragon's tell) still rolls.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { mobsQuery } from '../ecs/world.ts';
import { aheadOnScreen } from '../fight/fightView.ts';
import { playerFight } from '../fight/playerFight.ts';
import { withBossTarget } from '../game/bossCombat.ts';
import { dodgeDirection, dodgeSpeed, isDodgeInvincible } from '../game/dodge.ts';
import { dodgeBurst } from '../game/combatStance.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { cancelHeavy } from '../game/heavyAttack.ts';
import { cancelIntoDodge } from '../game/meleeString.ts';
import { PERFECT_HITSTOP_MS, applyPerfectDodge } from '../game/perfectDodge.ts';
import { worldNow } from '../game/worldClock.ts';
import { setIntent } from '../input/inputState.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Frame, Self } from './self.ts';

/** A press begins a roll, where the last one has rested. */
export function startDodge(p: Self, { live, input, at, asBeast, state }: Frame) {
  const { dodge, camera } = p, now = state.clock.elapsedTime;
  if (!live || !input.dodge) return;
  setIntent('dodge', false); // one press, one roll
  if (dodge.isActive || now - dodge.lastDodgeTime < dodge.cooldown) return;
  if (GameMethods.powers?.planted()) { dodge.lastDodgeTime = now; notifyDenied('planted'); return; }
  const ahead = new THREE.Vector3();
  aheadOnScreen(camera.getWorldDirection(ahead));
  const way = dodgeDirection(ahead.x, ahead.z, input); // ahead, with no key held

  cancelHeavy(); // a dodge drops a heavy's charge
  cancelIntoDodge(performance.now()); // and keeps the light string alive (an open window restarts; the step is kept)
  dodge.isActive = true;
  dodge.timeElapsed = 0;
  dodge.direction.set(way.x, 0, way.z);
  dodge.lastDodgeTime = now;
  emit(EVENTS.verbUsed, 'dodge');
  if (playerFight.ready && !asBeast) playerFight.dodge(way.x, way.z);
  useGameStore.setState({ isPlayerInvincible: () => isDodgeInvincible(dodge.isActive, dodge.timeElapsed, dodge.iframeDuration) });
  useGameStore.getState().playSpatialSound?.('swing', at, 1.4, 15);
  useGameStore.getState().triggerCameraShake?.(0.5);

  // PERFECT DODGE (game/perfectDodge.ts): pressed in the last moments of a nearby mob's windup, its strike never lands and it staggers,
  // open to a 1.5x riposte. The dodge is refunded, so perfect dodges chain. The dragon is a target too while it fights (its bite and
  // dive-bite are parryable).
  const perfect = applyPerfectDodge(withBossTarget(mobsQuery.entities), at, worldNow());
  if (!perfect.length) return;
  dodge.lastDodgeTime = now - dodge.cooldown;
  emit(EVENTS.verbUsed, 'perfectDodge');
  GameMethods.powers?.parried(mobsQuery.entities.find((m) => perfect.includes(m)) ?? null);
  const st = useGameStore.getState();
  if (!playerFight.ready) st.triggerHitstop?.(PERFECT_HITSTOP_MS);
  for (const m of perfect) {
    if (playerFight.ready) { playerFight.theirs.slipped(m); continue; }
    st.triggerGPUSparks?.(new THREE.Vector3(m.position.x, m.position.y + 0.8, m.position.z), '#d8f4ff', 22, 'lightning');
  }
  st.playSpatialSound?.('parry', at, 1.2, 20);
  GameMethods.spawnPerfectText?.(perfect[0].position);
}

/** The roll's speed this frame, in place of the walk's; still on the frame it ends. It is the same in every form: an escape one can count on. */
export function rollOn(p: Self, f: Frame) {
  const { dodge } = p;
  dodge.timeElapsed += f.bodyDt;
  if (dodge.timeElapsed >= dodge.duration) { endDodge(p); return; }
  const speed = dodgeSpeed(dodge.timeElapsed / dodge.duration);
  f.vx = dodge.direction.x * speed;
  f.vz = dodge.direction.z * speed;
  // The walk goes on from the roll's own speed. Marked as a burst, so the stance lets the ramp decay it instead of cutting it to the retreat's cap.
  p.planar = dodgeBurst(f.vx, f.vz);
}

export function endDodge({ dodge }: Self) {
  dodge.isActive = false;
  useGameStore.setState({ isPlayerInvincible: null });
}
