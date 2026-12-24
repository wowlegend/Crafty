// snare.ts: X held on a weakened monster binds it, and held with none in the aim by two of one's own it braids them into a hybrid. The
// times and the rests are game/soulbind.ts's; the thread that shows it is game/snareChannel.ts's.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { steadyEye } from '../combat/swingOrigin.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import type { Ally, Mob } from '../ecs/entity.ts';
import { bound, canBind, snareTakes } from '../game/allegiance.ts';
import { BEATEN_MS, beaten, isBeaten, reached } from '../game/spare.ts';
import { worldNow } from '../game/worldClock.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { FUSE_RADIUS, applyFusion, fuseKey, lookupHybrid, type HybridId } from '../game/hybrids.ts';
import { wornAdds } from '../game/relics.ts';
import { SOULBIND_JADE, clearSnareState, fireBindCeremony, writeSnareState } from '../game/snareChannel.ts';
import { FUSE_CHANNEL_SEC, SNARE_ARC, SNARE_CHANNEL_SEC, decideFuse, decideSoulbind } from '../game/soulbind.ts';
import { HYBRID_MODEL_URLS, loadCharacterModel } from '../render/characterModels.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Frame, Self } from './self.ts';

const SNARE_RANGE = 12, BESIDE_M = 6, BESIDE_ARC = Math.PI * 0.7;

/** The nearest one the aim holds that can be bound: hostile, no elite, no villager, and weak enough (game/allegiance.ts snareTakes). Asked every
 *  frame, for holding the aim is the skill. The one the thread is on keeps it, however near another steps. */
function snareTarget(p: Self, f: Frame): Mob | null {
  if (!GameMethods.checkMobsInMeleeCone) return null;
  const way = new THREE.Vector3();
  p.camera.getWorldDirection(way); // not levelled: aim where you look
  const from = steadyEye(f.body.translation(), new THREE.Vector3());
  // Snare Knot widens the aim.
  const candidates = GameMethods.checkMobsInMeleeCone(from, way, SNARE_RANGE, SNARE_ARC + wornAdds(useGameStore.getState(), 'snareArc')) || [];
  // One that lies beaten before them needs no aim: it is there for the taking.
  if (worldNow() - beaten.at < BEATEN_MS) candidates.push(...GameMethods.checkMobsInMeleeCone(from, way, BESIDE_M, BESIDE_ARC).filter((e) => isBeaten(e, worldNow()) && !candidates.includes(e)));
  const held = p.soulbind.channeling ? p.soulbind.targetId : null;
  let best: Mob | null = null, bestD = Infinity;
  for (const e of candidates) {
    if (!e || !snareTakes(e)) continue;
    const dx = e.position.x - from.x, dz = e.position.z - from.z;
    const d = e.id === held ? -1 : dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

/** A press that binds nothing says why, by whoever stands nearest in the aim. */
function whyNot(p: Self, f: Frame, target: Mob | null) {
  const { binds, playerPosition } = useGameStore.getState();
  if (target) { if (bound(alliesQuery.entities).length >= binds) notifyDenied('bind-full', `${binds}`); return; }
  if (fusePair(playerPosition)) return; // the key is the braid's
  const way = new THREE.Vector3(), from = steadyEye(f.body.translation(), new THREE.Vector3());
  p.camera.getWorldDirection(way);
  let near: Mob | null = null, d = Infinity;
  for (const e of GameMethods.checkMobsInMeleeCone?.(from, way, SNARE_RANGE, SNARE_ARC * 1.6) ?? []) { const far = from.distanceTo(e.position); if (e.health > 0 && far < d) { near = e; d = far; } }
  notifyDenied(!near ? 'bind-none' : !canBind(near) ? 'bind-never' : near.passive ? 'bind-calm' : 'bind-strong');
}

/** The two of one's own nearest the player, where two are near enough. */
function fusePair(at: { x: number; z: number } | null): [Ally, Ally] | null {
  if (!at || bound(alliesQuery.entities).length < 2) return null;
  const near = bound(alliesQuery.entities)
    .map((e) => ({ e, d: (e.position.x - at.x) ** 2 + (e.position.z - at.z) ** 2 }))
    .filter((o) => o.d <= FUSE_RADIUS * FUSE_RADIUS)
    .sort((a, b) => a.d - b.d);
  return near.length >= 2 ? [near[0].e, near[1].e] : null;
}

export function stepSnare(p: Self, f: Frame) {
  const st = useGameStore.getState(), { camera } = p, now = f.verbNow;
  const edge = f.input.snare && !p.prevSnare;
  p.prevSnare = f.input.snare;
  const target = snareTarget(p, f);
  if (edge && f.live && st.binds > 0) { reached.at = worldNow(); if (!p.soulbind.channeling) whyNot(p, f, target); }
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
    }
    clearSnareState();
  } else if (sm.channeling && target) {
    writeSnareState({
      channeling: true, targetId: target.id,
      progress: Math.min((now - sm.channelStart) / SNARE_CHANNEL_SEC, 1),
      from: { x: camera.position.x, y: camera.position.y - 0.25, z: camera.position.z },
      to: { x: target.position.x, y: target.position.y + 0.4, z: target.position.z },
    });
  } else clearSnareState();

  // The same key: a monster to bind wins, and the braid only starts where the pair makes something.
  const pair = target ? null : fusePair(st.playerPosition);
  const makes = pair && lookupHybrid(pair[0].baseType || pair[0].type, pair[1].baseType || pair[1].type);
  const { sm: fuse, action: fused } = decideFuse(p.fuse, {
    fuseEdge: edge,
    active: f.live,
    alive: st.isAlive,
    now,
    canStart: !!makes,
    pairKey: pair ? fuseKey(pair[0].id, pair[1].id) : null,
  });
  p.fuse = fuse;
  if (fused === 'fuse' && pair) {
    const hybrid = applyFusion(ecs, pair[0], pair[1]);
    if (!hybrid) return;
    const at = [hybrid.position.x, hybrid.position.y, hybrid.position.z] as const;
    st.playSpatialSound?.('bind', at, 0.7, 25);
    st.playSpatialSound?.('motifSoulbind', at, 1, 40);
    fireBindCeremony(hybrid.position);
  } else if (fuse.channeling && pair) {
    if (makes) void loadCharacterModel(HYBRID_MODEL_URLS[makes.id as HybridId]); // on its way while the thread runs, so that it stands there as the two are gone
    writeSnareState({ // the thread runs between the two
      channeling: true, targetId: pair[0].id,
      progress: Math.min((now - fuse.channelStart) / FUSE_CHANNEL_SEC, 1),
      from: { x: pair[0].position.x, y: pair[0].position.y + 0.4, z: pair[0].position.z },
      to: { x: pair[1].position.x, y: pair[1].position.y + 0.4, z: pair[1].position.z },
    });
  }
}
