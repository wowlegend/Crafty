// Dragon.tsx: the Shadow Dragon in its fight. This file mounts it and says what its frame does, in order; each step is a file of its own beside
// it, and self.ts holds what they share. Its rules are game/dragonMoves.ts and game/bossTier.ts, its flight and its machine step.ts, when it comes
// and what its fall gives encounter.ts. A chunk of its own, fetched when a fight is due (loader.ts).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { Camera, Group } from 'three';
import { dragonFoe } from '../fight/dragonFoe.ts';
import { bossCombat, resetBossCombat } from '../game/bossCombat.ts';
import { DRAGON_GROWN } from '../game/dragonMoves.ts';
import { bossTierStats } from '../game/bossTier.ts';
import { mayLight } from '../game/flashes.ts';
import { isWorldFrozen, worldDelta, worldNow } from '../game/worldClock.ts';
import { whileAway } from '../net/heartbeat.ts';
import { dragonEdge } from '../render/characterStyle.ts';
// Its light mounts with it: from the fixed light pool (render/lightPool.tsx).
import { PooledLight } from '../render/lightPool.tsx';
import { lookbookDragonHold } from '../render/lookbookState.ts';
import { eyeOf } from '../render/playerEye.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Triple } from '../types/place.ts';
import { tellDeeds } from './deeds.ts';
import { stepArrival, stepFall, stepWounds } from './fall.ts';
import { PuffFire } from '../render/puffFire.tsx';
import { flyAway, stepFlight, type Strength } from './fly.ts';
import { GroundMarks, stepMark } from './GroundMarks.tsx';
import { HOLD_RAMP, stepHeld } from './held.ts';
import { Lava, stepLava } from './Lava.tsx';
import { dragonModel, loadDragonModel } from './model.ts';
import { HEAD_REST_GLOW, stepBreath, stepGlow } from './mouth.ts';
import { readDragon } from './readings.ts';
import { makeSelf, STAGGER_PITCH, type Frame, type Self } from './self.ts';
import { clearShots, Fireballs, stepFireballs, stepRain } from './shots.tsx';

/** It circles once in view before its first fireball. */
const ENTERS_MS = 2200;
/** Between two askings for its body, each of which already tries for half a minute (utils/askAgain.ts). */
const ASKS_AGAIN_MS = 10_000;
/** How long it flashes red for a hit, seconds. */
const FLASH_S = 0.18;

interface DragonProps {
  bossActive: boolean;
  /** The encounter is won and the dragon still falling. */
  dying?: boolean;
  bossPositionRef: React.RefObject<Triple | null>;
  bossPhase: number; bossTier?: number;
}

/** What a perfect dodge, the heavy and the systems that hit monsters read of it, at the place it stood when this frame began. */
function noteRecord([x, y, z]: Triple, health: number, maxHealth: number) {
  const rec = bossCombat;
  rec.active = true;
  rec.health = health;
  rec.maxHealth = maxHealth;
  rec.position.x = x; rec.position.y = y; rec.position.z = z;
}

function stepDragonFrame(d: Self, f: Frame, strength: Strength) {
  const downed = bossCombat.staggerUntil > f.now || bossCombat.knockdownUntil > f.now;
  stepFlight(d, f, strength, eyeOf(f.camera).position);
  tellDeeds(d, f);
  stepRain(d, f);
  stepBreath(d, f);
  stepMark(d, f);
  stepGlow(d, f);
  stepFireballs(d, f);
  stepLava(d, f);
  if (d.flash > 0) d.flash -= f.delta;
  if (downed) f.group.rotation.x = STAGGER_PITCH;
}

/** Its body, or null until it is here. A download that will not come is asked for again. */
function useModel() {
  const [model, setModel] = useState(dragonModel);
  const [asked, askAgain] = useState(0);
  useEffect(() => {
    if (model) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined, live = true;
    void loadDragonModel().then((m) => { if (!live) return; if (m) setModel(m); else timer = setTimeout(() => askAgain((n) => n + 1), ASKS_AGAIN_MS); });
    return () => { live = false; clearTimeout(timer); };
  }, [model, asked]);
  return model;
}

export const Dragon = React.memo(({ bossActive, dying = false, bossPositionRef, bossPhase, bossTier = 0 }: DragonProps) => {
  const bossHealth = useGameStore((s) => s.bossHealth);
  // A returning dragon's speed and damage are its tier's (game/bossTier.ts).
  const { phases, health: fullHealth } = useMemo(() => bossTierStats(bossTier), [bossTier]);
  const phase = phases[bossPhase] ?? phases[0]!;
  const camera = useThree((s) => s.camera);
  const d = useMemo(() => makeSelf(bossPositionRef), [bossPositionRef]);
  const model = useModel();

  const lastHealth = useRef(bossHealth);
  useEffect(() => {
    if (bossHealth < lastHealth.current && mayLight('glint')) d.flash = FLASH_S;
    lastHealth.current = bossHealth;
  }, [bossHealth, d]);

  // The record outlives this mount: when it goes (the kill, a give-up) no active record with a pending windup may stay for a perfect dodge to
  // "parry". A fight opens with the dragon circling: its first move comes after ENTERS_MS, not on the frame it wakes.
  useEffect(() => {
    bossCombat.nextAt = worldNow() + ENTERS_MS;
    return () => { resetBossCombat(bossCombat); };
  }, []);
  useEffect(() => readDragon(d), [d]);

  const away = useRef<(dt: number) => void>(() => {});
  away.current = (dt) => {
    if (!bossActive || !d.at.current || !bossCombat.active) return;
    bossCombat.health = bossHealth;
    flyAway(d, dt, bossTier, bossPhase, phase, eyeOf(camera).position, worldNow());
  };
  useEffect(() => { const f = (dt: number) => away.current(dt); whileAway.add(f); return () => { whileAway.delete(f); }; }, []);

  const frame = useRef({} as Frame);
  useFrame((state, rawDelta) => {
    const at = d.at.current, { group } = d;
    if (dying && !bossActive && at && group) { stepFall(d); return; }
    bossCombat.dyingAt = 0;
    if (!bossActive || !at || !group) { clearShots(d); return; }
    // Before the freeze below, so that a fight that begins inside a hitstop is already a target.
    noteRecord(at, bossHealth, fullHealth);
    const hold = lookbookDragonHold();
    if (hold !== null) { stepHeld(d, camera as Camera, hold); return; }
    // A hitstop holds it whole: no step of its flight, and no blow, roar or fire either. Its timers read the world's clock, which stands too.
    if (isWorldFrozen()) return;
    // And a blade in it holds it where it stands, unless it is about something.
    if (!bossCombat.move && !bossCombat.strike && performance.now() < dragonFoe.heldUntil) return;
    const f = frame.current;
    f.now = worldNow(); f.delta = worldDelta(rawDelta); f.clock = state.clock.elapsedTime;
    f.camera = camera; f.tier = bossTier; f.phase = bossPhase; f.group = group;
    stepDragonFrame(d, f, phase);
    stepArrival(d, f.now);
    stepWounds(d, bossHealth / fullHealth, f.now);
  });

  if (!(bossActive || dying) || !bossPositionRef.current) return null;
  const edgeColor = dragonEdge(bossPhase).color;
  return (
    // The lookbook finds it by this name (scripts/visual/lookbook.mjs).
    <group name="crafty:dragon-chunk">
      <group ref={(el: Group | null) => { d.group = el; }} position={bossPositionRef.current}>
        {model ? <group scale={DRAGON_GROWN}><model.Body gltf={model.gltf} edgeColor={edgeColor} bossPhase={bossPhase} glowIntensity={HEAD_REST_GLOW} headMatRef={d.glow} holdRamp={HOLD_RAMP} /></group>
          // Until its body is here only its eyes are, in the dark.
          : [-0.3, 0.3].map((x) => (
            <mesh key={x} position={[x * DRAGON_GROWN, 3.5 * DRAGON_GROWN, 3.1 * DRAGON_GROWN]}>
              <sphereGeometry args={[0.16, 10, 8]} />
              <meshBasicMaterial color={edgeColor} toneMapped={false} />
            </mesh>
          ))}
        <PooledLight color={phase.color} intensity={3.4} distance={21} />
      </group>
      <GroundMarks d={d} />
      <PuffFire fire={d.fire} />
      <Fireballs d={d} />
      <Lava d={d} />
    </group>
  );
});
