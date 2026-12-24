// snare.ts: X held on a weakened monster binds it. The times and the rests are game/soulbind.ts's; the thread that shows it is
// game/snareChannel.ts's. A press that starts no thread is answered: why this one cannot be bound, or, with nobody to bind and no fight on, the
// page of the squad, where one of them is let go and two are made one (world/squadChoices.ts).
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { steadyEye } from '../combat/swingOrigin.ts';
import { alliesQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { bound, canBind, isBindable, snareTakes } from '../game/allegiance.ts';
import { BEATEN_MS, beaten, isBeaten, reached } from '../game/spare.ts';
import { getStance } from '../game/combatStance.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { readyIn } from '../game/hybrids.ts';
import { wornAdds } from '../game/relics.ts';
import { isCalm } from '../game/vitality.ts';
import { worldNow } from '../game/worldClock.ts';
import { SOULBIND_JADE, clearSnareState, fireBindCeremony, writeSnareState } from '../game/snareChannel.ts';
import { SNARE_ARC, SNARE_CHANNEL_SEC, decideSoulbind } from '../game/soulbind.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { named, stepFusion } from '../world/squadChoices.ts';
import type { Frame, Self } from './self.ts';

const SNARE_RANGE = 12, BESIDE_M = 6, BESIDE_ARC = Math.PI * 0.7;
/** With a full squad, a second press within this opens the page to let one go, seconds. */
const AGAIN_SEC = 5;

/** Who stands in the aim that a thread could ever be for, the nearest first. Asked every frame, for holding the aim is the skill. */
function inAim(p: Self, f: Frame): Mob[] {
  if (!GameMethods.checkMobsInMeleeCone) return [];
  const way = new THREE.Vector3();
  p.camera.getWorldDirection(way); // not levelled: aim where you look
  const from = steadyEye(f.body.translation(), new THREE.Vector3());
  // Snare Knot widens the aim.
  const all = GameMethods.checkMobsInMeleeCone(from, way, SNARE_RANGE, SNARE_ARC + wornAdds(useGameStore.getState(), 'snareArc')) || [];
  // One that lies beaten before them needs no aim: it is there for the taking.
  const now = worldNow();
  if (now - beaten.at < BEATEN_MS) all.push(...GameMethods.checkMobsInMeleeCone(from, way, BESIDE_M, BESIDE_ARC).filter((e) => isBeaten(e, now) && !all.includes(e)));
  const far = (e: Mob) => (e.position.x - from.x) ** 2 + (e.position.z - from.z) ** 2;
  return all.filter((e) => e && isBindable(e.type)).sort((a, b) => far(a) - far(b));
}

/** The press started no thread, and here is why. */
function answer(p: Self, f: Frame, near: Mob | undefined) {
  const s = useGameStore.getState(), squad = bound(alliesQuery.entities).length, page = () => { p.fullSaidAt = -Infinity; s.setShowFieldGuide?.(true); };
  if (near && !canBind(near)) { notifyDenied('bind-never'); return; }
  if (!near && isCalm(getStance(), s.lastHurtAt, worldNow())) { page(); return; } // no page goes up in a fight
  if (squad >= s.binds) {
    if (f.verbNow - p.fullSaidAt < AGAIN_SEC) { page(); return; }
    p.fullSaidAt = f.verbNow;
    notifyDenied('bind-full', s.binds);
  } else notifyDenied(!near ? 'bind-none' : near.passive && near.health >= near.maxHealth ? 'bind-calm' : 'bind-strong');
}

export function stepSnare(p: Self, f: Frame) {
  const st = useGameStore.getState(), { camera } = p, now = f.verbNow;
  const edge = f.input.snare && !p.prevSnare;
  p.prevSnare = f.input.snare;
  if (stepFusion(useGameStore, now)) return;
  if (edge && f.live && st.binds > 0) reached.at = worldNow();
  if (!edge && !p.soulbind.channeling) { clearSnareState(); return; }
  const near = inAim(p, f), held = p.soulbind.channeling ? p.soulbind.targetId : null;
  // The one the thread is on keeps it, however near another steps.
  const weak = near.filter(snareTakes), target = weak.find((e) => e.id === held) ?? weak[0] ?? null;
  const { sm, action } = decideSoulbind(p.soulbind, {
    snareEdge: edge,
    active: f.live,
    alive: st.isAlive,
    now,
    canSnare: bound(alliesQuery.entities).length < st.binds,
    targetId: target?.id ?? null,
  });
  p.soulbind = sm;
  if (action === 'bind') {
    const caught = sm.targetId ?? target?.id ?? null;
    const ally = caught !== null && GameMethods.captureMob ? GameMethods.captureMob(caught) : null;
    if (ally) {
      emit(EVENTS.verbUsed, 'snare');
      ally.color = new THREE.Color(ally.color).lerp(new THREE.Color(SOULBIND_JADE), 0.45).getStyle();
      st.playSpatialSound?.('bind', [ally.position.x, ally.position.y, ally.position.z], 1, 25);
      fireBindCeremony(ally.position);
      const makes = readyIn(bound(alliesQuery.entities).map((a) => a.type)).find((h) => h.of.includes(ally.type));
      if (makes) st.addNotification?.('notice.squad.fuse', 'success', { vars: { a: named(makes.of[0]), b: named(makes.of[1]), name: named(makes.id), key: 'X' } });
    }
    clearSnareState();
  } else if (sm.channeling && target) {
    writeSnareState({
      channeling: true, targetId: target.id,
      progress: Math.min((now - sm.channelStart) / SNARE_CHANNEL_SEC, 1),
      from: { x: camera.position.x, y: camera.position.y - 0.25, z: camera.position.z },
      to: { x: target.position.x, y: target.position.y + 0.4, z: target.position.z },
    });
  } else {
    clearSnareState();
    if (edge && f.live && st.isAlive && st.binds && now >= sm.cooldownUntil) answer(p, f, near[0]);
  }
}
