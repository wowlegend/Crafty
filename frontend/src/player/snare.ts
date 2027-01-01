// snare.ts: X held on a weakened monster binds it. The times and the rests are game/soulbind.ts's; the thread that shows it is
// game/snareChannel.ts's. A press that starts no thread is answered: why this one cannot be bound, or, with nobody to bind and no fight on, the
// page of the squad: who comes along, who stays at home, and what two of them become (world/squadChoices.ts).
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { blowLands, feetOf, feetUnderEye } from '../combat/blowPath.ts';
import { steadyEye } from '../combat/swingOrigin.ts';
import { alliesQuery, mobsQuery } from '../ecs/world.ts';
import type { Mob } from '../ecs/entity.ts';
import { bound, canBind, snareTakes } from '../game/allegiance.ts';
import { reached } from '../game/spare.ts';
import { inThread } from '../game/threadAim.ts';
import { getStance } from '../game/combatStance.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { readyIn } from '../game/hybrids.ts';
import { wornAdds } from '../game/relics.ts';
import { isCalm } from '../game/vitality.ts';
import { worldNow } from '../game/worldClock.ts';
import { SOULBIND_JADE, clearSnareState, fireBindCeremony, writeSnareState } from '../game/snareChannel.ts';
import { SNARE_CHANNEL_SEC, decideSoulbind } from '../game/soulbind.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { goesHome, named, roomAtHome, stepFusion } from '../world/squadChoices.ts';
import { act } from '../net/role.ts';
import type { Frame, Self } from './self.ts';

/** With a full squad and a full village, a second press within this opens the page to let one go, seconds. */
const AGAIN_SEC = 5;
const _way = new THREE.Vector3(), _from = new THREE.Vector3();

/** Who stands in the aim that a thread could ever be for, the best aimed at first. Asked every frame, for holding the aim is the skill. */
function inAim(p: Self, f: Frame): Mob[] {
  p.camera.getWorldDirection(_way);
  const s = useGameStore.getState(), from = steadyEye(f.at, _from), feet = feetUnderEye(from.y);
  // Snare Knot widens the aim. The thread goes where a blow would: round no corner, and into no cave underfoot.
  return inThread(mobsQuery.entities, from, _way, worldNow(), wornAdds(s, 'snareArc')).filter((e) => blowLands(s.getMobFloor, from, feet, e.position, feetOf(e)));
}
/** Whoever a press would take now, for the sign at the top of the screen (player/mirror.ts). */
export const takeable = (p: Self, f: Frame): Mob | null => (useGameStore.getState().binds > 0 && canTake() ? inAim(p, f).find(snareTakes) ?? null : null);
/** Whether there is room for one more, at the player's side or at home. */
const canTake = () => { const s = useGameStore.getState(); return s.binds > 0 && (bound(alliesQuery.entities).length < s.binds || roomAtHome(s)); };

/** This one is theirs from now on, for their own pets, and for whoever fights beside them. */
function asks({ id }: Mob) {
  reached.id = id;
  act('bind.ask', id);
}
/** The press started no thread, and here is why. */
function answer(p: Self, f: Frame, near: Mob | undefined) {
  const s = useGameStore.getState(), page = () => { p.fullSaidAt = -Infinity; s.setShowFieldGuide?.(true); };
  if (near && !canBind(near)) { notifyDenied('bind-never'); return; }
  if (!near && isCalm(getStance(), s.lastHurtAt, worldNow())) { page(); return; } // no page goes up in a fight
  if (!canTake()) {
    if (f.verbNow - p.fullSaidAt < AGAIN_SEC) { page(); return; }
    p.fullSaidAt = f.verbNow;
    notifyDenied('bind-full');
  } else {
    if (near) asks(near); // theirs from now on: the pets keep off it
    notifyDenied(!near ? 'bind-none' : near.passive && near.health >= near.maxHealth ? 'bind-calm' : bound(alliesQuery.entities).length ? 'bind-leave' : 'bind-strong');
  }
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
    canSnare: canTake(),
    targetId: target?.id ?? null,
  });
  p.soulbind = sm;
  if (edge && sm.channeling && target) asks(target);
  if (action === 'bind') {
    const caught = sm.targetId ?? target?.id ?? null, full = bound(alliesQuery.entities).length >= st.binds;
    const ally = caught !== null && GameMethods.captureMob ? GameMethods.captureMob(caught) : null;
    if (ally) {
      emit(EVENTS.verbUsed, 'snare');
      ally.color = new THREE.Color(ally.color).lerp(new THREE.Color(SOULBIND_JADE), 0.45).getStyle();
      st.playSpatialSound?.('bind', [ally.position.x, ally.position.y, ally.position.z], 1, 25);
      fireBindCeremony(ally.position);
      const type = ally.type, first = ![...st.squad, ...st.home].some((m) => m.type === type), home = full && goesHome(useGameStore, ally);
      emit(EVENTS.friendNews, { kind: 'joined', type, home, first: first || !!ally.starlit, starlit: !!ally.starlit });
      const makes = home ? undefined : readyIn(bound(alliesQuery.entities).map((a) => a.type)).find((h) => h.of.includes(type));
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
