import React, { useRef, useState, useEffect, useLayoutEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei/web/Html.js';
import { Outlines } from './Outlines.tsx';
import { ownLook } from './ownLook.ts';
import * as THREE from 'three';
import type { Ally, Mob } from '../ecs/entity.ts';
import { useGameStore } from '../store/useGameStore';
import { GameMethods } from '../GameMethods.ts';
import { MOB_TYPES } from '../game/mobTypes';
import { hasHostileEyes } from '../game/mobFeatures';
import { flinchTilt } from '../game/mobHitFx';
import { windupRamp, WINDUP_MS } from '../game/attackTelegraph';
import { isStaggered, staggerPose } from '../game/perfectDodge.js';
import { BEATEN_MS, isBeaten } from '../game/spare.ts';
import { isFrozen } from '../game/frost.js';
import { heldByIce } from '../game/freeze.js';
import { tossHeight } from '../game/mobSlide.js';
import { dissolvePose, DEATH_DISSOLVE_MS } from '../game/deathFx';
import { realDelta, worldDelta, worldNow } from '../game/worldClock.js';
import { Panel, Icon } from '../ui/primitives/index.js';
import { MobToonMaterial } from './MobToonMaterial.tsx';
import { OUTLINE } from './characterStyle.ts';
import { TIERS } from './quality.js';
import { mobLook, applyMobLook, type Contact, type MobLook } from './feedbackGrammar.ts';
import { mobTones, HOSTILE_EYE } from './mobTones.ts';
import { TraitLook } from './TraitLook.tsx';
import { rankStature } from '../night/eliteLook.ts';
import { featureColor, mobFeatures, type FeatureBox } from '../game/mobFeatures.ts';
import { useT, type Line } from '../i18n/i18n.ts';
import { characterModelUrl, characterModel, loadCharacterModel, type CharacterModel } from './characterModels.ts';
import { settlerLine } from '../game/road.ts';

// MobModel + HealthBar — the mob render cluster, extracted BYTE-EXACT from SimplifiedNPCSystem.jsx
// (S3-M6 NPC de-monolith). NPCSystem imports MobModel.

// Mob-distinctness T3: a feature box's shade from its `tone` hint — 'bone' = a pale off-white (horns,
// ribs), 'dark' = the body color crushed ~55% (shoulder slabs, moss-crown), else the body color.

/** A mob's look this frame, as mobLook fills it, and what writes it into one of its meshes. */
interface Look extends MobLook { seq: Contact; visit(child: THREE.Object3D): void }

/** How long a mob whose body came after it takes to rise out of the ground, seconds. */
const RISE_S = 0.45;

const _over = new THREE.Vector3();
/** Where a villager's words stand: over their head, and never up in the compass and the goal at the top of the screen. */
function underTheWay(el: THREE.Object3D, camera: THREE.Camera, size: { width: number; height: number }): number[] {
  _over.setFromMatrixPosition(el.matrixWorld).project(camera);
  const top = size.height < 560 ? 132 : size.height > size.width ? 250 : 190;
  return [Math.max(130, Math.min(size.width - 130, ((_over.x + 1) * size.width) / 2)), Math.max(top, ((1 - _over.y) * size.height) / 2)];
}

const MobModel = React.memo(({ entity }: { entity: Mob | Ally }) => {
  const t = useT();
  const groupRef = useRef<THREE.Group>(null);
  const legRefs = useRef<(THREE.Mesh | null)[]>([]);
  const prevPos = useRef<{ x: number; z: number }>(null);
  const syncedOnce = useRef(false);
  const tossed = useRef(false);
  const modelRef = useRef<THREE.Group>(null);

  const mobConfig = MOB_TYPES[entity.type] || MOB_TYPES.pig;
  // S2-B3-M6: HYBRIDS carry their own parametric dims/legMode on the ENTITY (no MOB_TYPES entry);
  // every pre-M6 entity lacks these fields and falls back to its type's.
  const [bodyW, bodyH, bodyD] = entity.bodySize || mobConfig.bodySize;
  const [headW, headH, headD] = entity.headSize || mobConfig.headSize;

  // Mob-distinctness T3: per-type silhouette feature boxes (pure game/mobFeatures), derived from the
  // body dims. Empty for unfeatured types (pig, spider) -> zero render change for them.
  const features = useMemo(
    () => mobFeatures(entity.type, { bodyW, bodyH, bodyD, headW, headH, headD }),
    [entity.type, bodyW, bodyH, bodyD, headW, headH, headD],
  );

  // Two more tones on parts the mob already has (render/mobTones.ts): a lighter head, darker legs.
  const tones = useMemo(() => mobTones(entity.color), [entity.color]);

  const qualityTier = useGameStore(state => state.qualityTier) || 'low';
  const q = TIERS[qualityTier as keyof typeof TIERS] || TIERS.low;

  // This mob's look this frame and its contact sequence (render/feedbackGrammar.js), written into its materials below.
  // `visit` is made once, so the per-frame traverse allocates nothing.
  const look = useMemo(() => {
    const l: Look = {
      seq: {}, phase: 'rest', telegraph: 0, flash: 0, squash: 0, chill: 0, blood: false, red: 0, outline: new THREE.Color(), rim: new THREE.Color(),
      visit: (child) => { const { material } = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>; if (material) applyMobLook(material, l); },
    };
    return l;
  }, []);

  // A character with an authored body (render/characterModels.js: the hub NPCs and the mob types in its table) draws it once
  // loaded; until then it is not drawn and does nothing, and then a monster rises out of the ground. The box is for a kind with
  // no body yet, and for one whose body failed to load.
  const bodyModelUrl = characterModelUrl(entity);
  const [bodyModel, setBodyModel] = useState<CharacterModel | null>(() => (bodyModelUrl ? characterModel(bodyModelUrl) : null));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!bodyModelUrl || bodyModel) return undefined;
    let live = true;
    loadCharacterModel(bodyModelUrl).then((model) => { if (!live) return; if (model) setBodyModel(model); else setFailed(true); });
    return () => { live = false; };
  }, [bodyModelUrl, bodyModel]);
  const bodyReady = !!bodyModel;
  const unmade = !!bodyModelUrl && !failed && !bodyReady && !entity.missionBody;
  const risen = useRef(unmade ? 0 : 1); // of the way up; one whose model was here when it came simply stands there
  if (bodyModel?.crawls || entity.passive) risen.current = 1; // its feet hold the ground they were put on (motion/crawl.ts), or it is no monster: it is simply there
  const riseRef = useRef<THREE.Group>(null), wornRef = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    if (!unmade) return undefined;
    entity.unmade = true;
    return () => { entity.unmade = false; };
  }, [entity, unmade]);
  const authored = useRef(false); // read in the frame loop: which body is drawn
  authored.current = bodyReady;
  const recorded = useRef(false); // it moves by recorded clips (motion/), which reel and give way by themselves
  recorded.current = bodyReady && !!(bodyModel?.motion || bodyModel?.crawls);

  const [dialogue, setDialogue] = useState<Line | null>(null);

  useEffect(() => {
    if (entity.type !== 'villager') return undefined;
    let said: Line | null = null;

    const interval = setInterval(() => {
      const playerPos = useGameStore.getState().playerPosition;
      if (!playerPos) return;

      const dx = entity.position.x - playerPos.x;
      const dy = entity.position.y - playerPos.y;
      const dz = entity.position.z - playerPos.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      const near = dist < 3.5;
      if (!entity.isNPC) entity.met = near; // a settler waves with its greeting; a neighbour's is the systems' to say (AIWorkerSystem)
      const s = useGameStore.getState();
      const line = near && !entity.isNPC && !s.spineCard && !s.missionCard && !s.missionShot ? settlerLine(s) : null; // a neighbour has their Talk, and nobody speaks over the story
      setDialogue(line);
      if (line !== said) { said = line; if (line) entity.speaksUntil = worldNow() + 2200; }
    }, 250);

    return () => clearInterval(interval);
  }, [entity.position, entity.type, entity.isNPC]);

  // No two of a kind are quite one size; a mission's giant is as large as it says.
  const own = useMemo(() => ownLook(entity.type, entity.id), [entity]);
  const sizeRef = useRef<THREE.Group>(null), sized = useRef(entity.missionSize || own.size);
  useFrame((state, frameDelta) => {
    const delta = worldDelta(frameDelta); // the whole model holds through a hitstop (R2.6)
    // The windup telegraph and the leg cycle read the WORLD clock — the worker stamps windupUntil in it (R2.7).
    // The hit flash and the death dissolve stay on the wall clock: they are stamped by it, and the flash IS the impact.
    const wnow = worldNow();
    if (!groupRef.current) return;
    // One that grows, or shrinks back (powers/hearts.ts), does it in a breath.
    const size = entity.missionSize || own.size;
    if (sizeRef.current) sizeRef.current.visible = !entity.missionHidden; // under the ground, or nowhere the light is (night/lords)
    if (sizeRef.current && sized.current !== size) {
      sized.current += (size - sized.current) * (1 - Math.exp(-delta * 9));
      if (Math.abs(size - sized.current) < 0.01) sized.current = size;
      sizeRef.current.scale.setScalar(sized.current);
      sizeRef.current.position.y = (sized.current - 1) / 2;
    }

    if (risen.current < 1 && !unmade && riseRef.current) {
      risen.current = Math.min(1, risen.current + realDelta(frameDelta) / RISE_S);
      const left = (1 - risen.current) ** 2;
      riseRef.current.position.y = -left * (bodyH + headH + 0.4);
      if (wornRef.current) wornRef.current.position.y = riseRef.current.position.y;
    }

    // 1. Sync position/rotation from the ECS entity (No React State!). The AI worker ticks at
    // 15Hz now (see AIWorkerSystem) — this exponential damp is what turns 15Hz authority updates
    // into smooth render-rate motion. The first frame pins an EXACT copy.
    if (!syncedOnce.current || entity.snapSync) {
      // exact copy: first frame / a knockback impulse this frame
      // (snapSync — review-fix: the damp must not low-pass the hit shove; flash+flinch+shove
      // together are the instant hit channel).
      groupRef.current.position.copy(entity.position);
      groupRef.current.rotation.y = entity.rotation;
      syncedOnce.current = true;
      entity.snapSync = false;
    } else {
      // S2-B3 feel pass: the ALLY SWING PULSE — allies deal damage on a 1.5s cooldown but had
      // ZERO visible motion (a legibility gap). For 0.2s after the bridge stamps lastAllyAttack,
      // a squash-stretch pulse reads as the swing. Transient scale only.
      if (entity.swung) { entity.swung = false; entity.lastAllyAttack = state.clock.elapsedTime; entity.lastAttackTime = wnow; } // a friend's
      if ((entity.isAlly || entity.isCompanion) && entity.lastAllyAttack) {
        const since = state.clock.elapsedTime - entity.lastAllyAttack;
        if (since >= 0 && since < 0.2) {
          const p = 1 + 0.18 * Math.sin(Math.PI * (since / 0.2));
          groupRef.current.scale.set(p, 2 - p, p); // squash-stretch (volume-ish preserving)
        } else if (groupRef.current.scale.x !== 1) {
          groupRef.current.scale.set(1, 1, 1);
        }
      }
      // Hitstop holds the WORLD, not only the player (EXTERNAL-BASELINE #3): while frozen the damp takes no
      // step (delta is the world delta), so the mob you hit stops where it stood and resumes from there.
      // A body thrown at the player is drawn close on its true place: eased as a walk is, it would arrive after its blow.
      const t = Math.min(1, delta * (entity.rushing ? 24 : 10));
      groupRef.current.position.lerp(entity.position, t);
      const cur = groupRef.current.rotation.y;
      const dr = Math.atan2(Math.sin(entity.rotation - cur), Math.cos(entity.rotation - cur));
      groupRef.current.rotation.y = cur + dr * t;
    }

    // A blow that lifts it (game/mobSlide.js): drawn off the ground, while the mob's own feet stay on it.
    const lift = tossHeight(entity, wnow);
    if (lift > 0 || tossed.current) {
      groupRef.current.position.y = entity.position.y + lift;
      tossed.current = lift > 0;
    }

    // The look this frame (render/feedbackGrammar.js): contact (a 70 ms flash on the lit band, a white edge, a 50 ms
    // squash, all by the feedback dial), else a stagger, else a windup heating the edge, else rest.
    mobLook(entity, performance.now(), wnow, useGameStore.getState().juiceIntensity ?? 1, look.seq, look);
    if (entity.missionLord) GameMethods.lords?.edge(entity, look);
    // Written into the hulls and the rim materials before the pose: a dying mob's pose returns early, and the killing
    // blow is the one hit that must still show its contact. Uniforms only, never a colour or an emissive, so every part
    // keeps its authored tone and the toon bands stay readable.
    groupRef.current.traverseVisible(look.visit); // not down the bones, which are hidden

    // 2. Squash & Tilt Flinch Animation
    if (modelRef.current) {
      if (entity.dyingUntil) {
        if (entity.inPieces) { modelRef.current.scale.setScalar(0.001); return; }
        // The corpse falls, lies a moment and fades into the ground (game/deathFx.js). An authored body falls in its own
        // clip; a box topples whole. Wins over flinch and windup.
        const dp = dissolvePose(windupRamp(performance.now(), entity.dyingUntil, DEATH_DISSOLVE_MS));
        modelRef.current.scale.setScalar(Math.max(0.001, dp.scale));
        modelRef.current.rotation.set(authored.current ? 0 : -dp.tip, 0, 0);
        return;
      }
      if (isFrozen(entity, wnow) || heldByIce(entity, wnow)) return; // ice holds the pose it was caught in
      const hitElapsed = entity.lastHit ? (performance.now() - entity.lastHit) : Infinity;
      if (recorded.current) {
        modelRef.current.scale.set(1, 1, 1);
        modelRef.current.rotation.set(0, 0, 0);
      } else if (hitElapsed < 250) {
        const t = hitElapsed / 250;
        // Sine curve 0 -> 1 -> 0, the tilt's 250 ms; under an authored body's own hit clip it only says from where.
        const wave = Math.sin(t * Math.PI) * (authored.current ? 0.45 : 1);
        // The contact squash: Y to 0.85 and X/Z to 1.10 at its peak, over about 50 ms after the flash.
        modelRef.current.scale.set(1 + look.squash * 0.1, 1 - look.squash * 0.15, 1 + look.squash * 0.1);

        // Tilt the model in the direction it was hit (entity.hitDirection = away-from-player, world),
        // converted into the model's facing-local frame. Falls back to a flat back-lean if no dir yet.
        const hd = entity.hitDirection;
        if (hd) {
          const tl = flinchTilt(hd.x, hd.z, entity.rotation || 0, wave);
          modelRef.current.rotation.x = tl.pitch;
          modelRef.current.rotation.z = tl.roll;
        } else {
          modelRef.current.rotation.x = -0.2 * wave;
          modelRef.current.rotation.z = 0;
        }
      } else if (isBeaten(entity, wnow)) {
        // Beaten, on its side, breathing: it can be bound (game/spare.ts).
        const down = Math.min(1, (BEATEN_MS - (entity.beatenUntil! - wnow)) / 260), up = Math.min(1, (entity.beatenUntil! - wnow) / 400), k = Math.min(down, up);
        modelRef.current.scale.set(1, 1 + Math.sin(wnow * 0.006) * 0.03 * k, 1);
        modelRef.current.rotation.set(0, 0, 1.25 * k * k * (3 - 2 * k));
      } else if (isStaggered(entity, wnow)) {
        // The perfect dodge's STAGGER: reeling, so the riposte window reads from across the fight.
        const sp = staggerPose(wnow);
        modelRef.current.scale.set(sp.scaleXZ, sp.scaleY, sp.scaleXZ);
        modelRef.current.rotation.x = sp.pitch;
        modelRef.current.rotation.z = sp.roll;
      } else if (entity.windupUntil && wnow < entity.windupUntil) {
        // M2 #4 ANTICIPATION: coil back + crouch, accelerating toward the strike, so the player can
        // read (and dodge) the incoming attack. Flinch above wins if a hit landed mid-windup.
        const wt = windupRamp(wnow, entity.windupUntil, entity.windupMs || WINDUP_MS);
        const ease = authored.current ? 0 : wt * wt; // accelerate the coil near the strike; an authored body coils in its clip
        modelRef.current.scale.set(1 + ease * 0.06, 1 - ease * 0.12, 1 + ease * 0.06);
        modelRef.current.rotation.x = -0.18 * ease; // lean/coil back
        modelRef.current.rotation.z = 0;
      } else {
        modelRef.current.scale.set(1, 1, 1);
        modelRef.current.rotation.set(0, 0, 0);
      }
    }

    // 3. Procedural Mob Animations & IK — gait speed reads the DAMPED group motion (moves every
    // frame), not the raw entity position (15Hz authority steps: zero delta on 3 of 4 frames
    // would stall the leg-swing/IK `speed > 0` checks between AI ticks).
    const gp = groupRef.current.position;
    if (!prevPos.current) prevPos.current = { x: gp.x, z: gp.z };
    const dx = gp.x - prevPos.current.x;
    const dz = gp.z - prevPos.current.z;
    const velocity = Math.sqrt(dx*dx + dz*dz);
    prevPos.current.x = gp.x;
    prevPos.current.z = gp.z;

    const time = wnow * 0.01; // the WORLD clock: legs hold through a hitstop
    const speed = velocity * 15;
    const swing = speed > 0.05 ? Math.sin(time) * 0.6 : 0;
    if ((entity.legMode ? entity.legMode !== 'spider' : entity.type !== 'spider')) {
      if (legRefs.current[0]) legRefs.current[0].rotation.x = swing;
      if (legRefs.current[1]) legRefs.current[1].rotation.x = -swing;
      if (legRefs.current[2]) legRefs.current[2].rotation.x = -swing;
      if (legRefs.current[3]) legRefs.current[3].rotation.x = swing;

      // IK height snapping (epsilon-gated like the swing: the damp's asymptote keeps speed>0 for
      // seconds after a stop, which kept these 4 raycasts/mob firing — review-fix 2026-06-10)
      const { getMobFloor } = useGameStore.getState();
      if (getMobFloor && speed > 0.05) {
        const checkIK = (mesh: THREE.Mesh | null, offsetX: number, offsetZ: number) => {
          if (!mesh) return;
          const cosR = Math.cos(entity.rotation);
          const sinR = Math.sin(entity.rotation);
          const worldX = entity.position.x + (offsetX * cosR + offsetZ * sinR);
          const worldZ = entity.position.z + (-offsetX * sinR + offsetZ * cosR);
          // The floor under the feet, not the column top: under a roof the legs reached for the roof (R7.1).
          const groundY = getMobFloor(worldX, worldZ, entity.position.y - 0.5);
          if (groundY !== null && Number.isFinite(groundY)) {
             const targetY = groundY - entity.position.y;
             mesh.position.y += (Math.max(-0.3, targetY + 0.3) - mesh.position.y) * 0.2;
          }
        };
        checkIK(legRefs.current[0], -bodyW / 3, bodyD / 4);
        checkIK(legRefs.current[1], bodyW / 3, bodyD / 4);
        checkIK(legRefs.current[2], -bodyW / 3, -bodyD / 4);
        checkIK(legRefs.current[3], bodyW / 3, -bodyD / 4);
      }
    } else {
      legRefs.current.forEach((leg, i) => {
        if (leg) leg.rotation.x = speed > 0.05 ? Math.sin(time + i) * 0.3 : 0;
      });
    }
  });

  const featureMesh = (f: FeatureBox, i: number) => (
    <mesh key={`feat-${i}`} castShadow receiveShadow position={f.pos} rotation={f.rot || [0, 0, 0]}>
      <boxGeometry args={f.box} />
      <MobToonMaterial color={featureColor(f.tone, entity.color)} />
      {q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
    </mesh>
  );

  return (
    // name and userData.entity: which live mob this model draws, for a tool that reads the scene.
    <group ref={groupRef} name="mob" userData={{ entity }} position={[entity.position.x, entity.position.y, entity.position.z]} rotation={[0, entity.rotation, 0]}>
      {/* A giant of its kind (missionSize) grows from its feet, half a metre under the mob's own point. */}
      <group ref={sizeRef} scale={entity.missionSize || own.size} position={[0, ((entity.missionSize || own.size) - 1) / 2, 0]}>
      <group ref={modelRef}><group ref={riseRef} position={[0, risen.current < 1 ? -(bodyH + headH + 0.4) : 0, 0]}><group {...rankStature(entity.elite)}>
        {/* A mission's own guardian is drawn by its mission's scene (missions/tower/scene.tsx). */}
        {entity.missionBody ? null : (<>
        {bodyModel && (<>
          <bodyModel.Body gltf={bodyModel.gltf} motion={bodyModel.motion} outline={!!q.charOutline} entity={entity} look={own} />
        </>)}
        {!bodyReady && (!bodyModelUrl || failed) && (<>
        {/* Body */}
        <mesh castShadow receiveShadow position={[0, bodyH / 2, 0]}>
          <boxGeometry args={[bodyW, bodyH, bodyD]} />
          <MobToonMaterial color={entity.color} />
          {q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
        </mesh>
        {/* Head */}
        <mesh castShadow receiveShadow position={[0, bodyH + headH / 2, bodyD / 3]}>
          <boxGeometry args={[headW, headH, headD]} />
          <MobToonMaterial color={tones.head} />
          {q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
        </mesh>
        {/* Eyes for hostile mobs, flush with the head: its shadow is theirs, so they are not drawn in the shadow maps */}
        {hasHostileEyes(entity, mobConfig) && (
          <>
            <mesh receiveShadow position={[-0.15, bodyH + headH / 2, bodyD / 3 + headD / 2 + 0.01]}>
              <boxGeometry args={[0.15, 0.1, 0.02]} />
              <meshBasicMaterial color={HOSTILE_EYE} />
            </mesh>
            <mesh receiveShadow position={[0.15, bodyH + headH / 2, bodyD / 3 + headD / 2 + 0.01]}>
              <boxGeometry args={[0.15, 0.1, 0.02]} />
              <meshBasicMaterial color={HOSTILE_EYE} />
            </mesh>
          </>
        )}
        {/* Custom villager details: green eyes + protruding nose */}
        {entity.type === 'villager' && (
          <>
            {/* Green eyes */}
            <mesh receiveShadow position={[-0.15, bodyH + headH / 2 + 0.05, bodyD / 3 + headD / 2 + 0.01]}>
              <boxGeometry args={[0.1, 0.08, 0.02]} />
              <meshBasicMaterial name="eye" color="#00aa44" />
            </mesh>
            <mesh receiveShadow position={[0.15, bodyH + headH / 2 + 0.05, bodyD / 3 + headD / 2 + 0.01]}>
              <boxGeometry args={[0.1, 0.08, 0.02]} />
              <meshBasicMaterial name="eye" color="#00aa44" />
            </mesh>
            {/* Protruding nose */}
            <mesh castShadow receiveShadow position={[0, bodyH + headH / 2 - 0.1, bodyD / 3 + headD / 2 + 0.06]}>
              <boxGeometry args={[0.12, 0.25, 0.15]} />
              <MobToonMaterial color="#d2b48c" />
              {q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
            </mesh>
          </>
        )}
        {/* Legs */}
        {(entity.legMode ? entity.legMode !== 'spider' : entity.type !== 'spider') ? (
          <>
            <mesh castShadow receiveShadow ref={(el) => { legRefs.current[0] = el; }} position={[-bodyW / 3, -0.3, bodyD / 4]}><boxGeometry args={[0.25, 0.6, 0.25]} /><MobToonMaterial color={tones.leg} />{q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}</mesh>
            <mesh castShadow receiveShadow ref={(el) => { legRefs.current[1] = el; }} position={[bodyW / 3, -0.3, bodyD / 4]}><boxGeometry args={[0.25, 0.6, 0.25]} /><MobToonMaterial color={tones.leg} />{q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}</mesh>
            <mesh castShadow receiveShadow ref={(el) => { legRefs.current[2] = el; }} position={[-bodyW / 3, -0.3, -bodyD / 4]}><boxGeometry args={[0.25, 0.6, 0.25]} /><MobToonMaterial color={tones.leg} />{q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}</mesh>
            <mesh castShadow receiveShadow ref={(el) => { legRefs.current[3] = el; }} position={[bodyW / 3, -0.3, -bodyD / 4]}><boxGeometry args={[0.25, 0.6, 0.25]} /><MobToonMaterial color={tones.leg} />{q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}</mesh>
          </>
        ) : (
          [...Array(8)].map((_, i) => (
            <mesh castShadow receiveShadow ref={(el) => { legRefs.current[i] = el; }} key={i} position={[
              Math.cos((i / 8) * Math.PI * 2) * 0.8, 0, Math.sin((i / 8) * Math.PI * 2) * 0.8
            ]} rotation={[0, 0, Math.PI / 4]}>
              <boxGeometry args={[0.1, 0.8, 0.1]} />
              <MobToonMaterial color={tones.leg} />
              {q.charOutline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
            </mesh>
          ))
        )}
        {/* Mob-distinctness T3: per-type SILHOUETTE features (game/mobFeatures) — static boxes in the
            body-local frame, same toon material + inverted-hull outline as the body so the creature
            reads as ONE form; `tone` shades them. Empty for unfeatured types (no render change). */}
        {features.map(featureMesh)}
        </>)}
        </>)}
      </group></group></group>
      {!unmade && (entity.trait || entity.affix) && <group ref={wornRef} position={[0, risen.current < 1 ? -(bodyH + headH + 0.4) : 0, 0]}><TraitLook entity={entity} /></group>}
      </group>
      {/* The floating HP bar is now owned by render/Nametags.jsx (token-colored, LOD-culled,
          name-only for passives/allies) — the legacy plane HealthBar was deleted to stop the
          double-bar (it stacked under the nametag bar on hostiles + showed a stray green bar on passives). */}
      {dialogue && (
        <Html position={[0, bodyH + headH + 0.8, 0]} center calculatePosition={underTheWay}>
          <Panel
            variant="raise"
            className="px-3 py-2 text-text text-center flex flex-col items-center justify-center pointer-events-none select-none"
            style={{ minWidth: '160px', maxWidth: '240px', whiteSpace: 'normal', wordBreak: 'break-word' }}
          >
            <div className="flex items-center gap-1 text-accent font-display mb-0.5 text-xs tracking-wider uppercase">
              <Icon name="rune" size={12} /> {t('compass.villager')}
            </div>
            <div className="text-sm leading-snug">{t(dialogue)}</div>
          </Panel>
        </Html>
      )}
    </group>
  );
});

export { MobModel };
