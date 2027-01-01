import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Motion } from '../motion/pack.ts';
import type { HoundMind } from '../pets/HoundBody.tsx';
import type { Fighter } from './recorded.ts';
import type { EntityId, Mob } from '../ecs/entity.ts';
import { BodyGlowMaterial, MobRealMaterial } from './MobRealMaterial.tsx';
import { BLOOM_THRESHOLD, linearLuminance } from './hdrGain.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModel } from './modelLoader.ts';
import { WHOLE_M, wantPictures } from './nearPictures.ts';
import { leaderNow, realDelta, worldDelta, worldNow } from '../game/worldClock.ts';
import { combatPose, drawAs, foldFar, foundAsleep, lookAt, makeCharacterInstance, stepCharacter, stepCrawlingCharacter, stepRecordedCharacter, type CharacterInstance, type FolkClip, type Skinned } from './characterInstance.ts';
import { speak } from './gaze.ts';
import { FlatBones } from './flatBones.ts';
import { isFrozen } from '../game/frost.ts';
import { feetOf } from '../combat/blowPath.ts';
import { heldByIce } from '../game/freeze.ts';
import { groundAt } from '../motion/ground.ts';
import { bendIf } from '../fight/bend.ts';
import { eyeOf } from './playerEye.ts';
import { showsAs } from '../fight/seen.ts';
import { canCrawl } from './crawling.ts';
import { isCreatureType } from '../game/creatureIds.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { starlitTurn } from '../game/starlit.ts';
import { Starlight } from './Starlight.tsx';
import { dozes, liesDown, makeCalm, stepCalm } from '../game/wildLife.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { players } from '../net/players.ts';
import { recordingOf } from '../motion/recordings.ts';
import { makeFolkMind, stepFolk } from './folk.ts';
import { soundOfWork } from './workSounds.ts';
import { RankWear, drawnTop, rankWear } from './RankWear.tsx';
import { RANK, useGear } from './rankGear.ts';
import { LordMist } from './LordMist.tsx';
import { BURNS, Burning } from './Burning.tsx';
import { BLOOD_COAT, bloodGlow } from './rankPieces.ts';
import { isBloodRank } from '../game/eliteRank.ts';
import { joinCrowd } from './crowdMembers.ts';
import { inTheWay, thins } from './standAside.ts';
import type { OwnLook } from './ownLook.ts';
import { loadCharacterModel, WARDEN_MODEL_URL } from './characterModels.ts';
import { golemOfUrl, heartOfUrl } from './heartUrl.ts';
import { heartMoves, oreheartOf } from './oreheart.ts';
import type { Rank } from '../utils/turns.ts';

// An authored character body (render/characterModels.ts), drawn inside MobModel, so it keeps
// every look the mob render writes into its materials: the contact flash and edge, the flinch, the fade of a corpse. It wears
// the realistic material (render/MobRealMaterial.tsx); what glows (eyes, embers) is drawn unlit in its own painted
// colour, lifted over the bloom threshold. Its bones come from the model's own copy (one for each mounted character):
// they stand, walk or run by how fast the body moves over the ground, take a fight's clips from the stamps on its
// `entity`, turn the head to whoever it watches, and swing its loose parts (render/springBones.ts). This module is a lazy
// chunk with three's GLTFLoader: render/characterModels.ts fetches it with the first model (loadCharacter).
/** Whose body it is: a creature's live record, or the stamps of a hound, which is no creature. */
type Owner = Fighter & HoundMind & { readonly id?: EntityId; /** Of two who talk, the one who begins. */ first?: boolean };
/** What a body remembers between frames. */
interface Memory { x: number; z: number; mps: number; vx: number; vz: number; skipped: number; frame: number; crusted: boolean; fresh: boolean; thin: number }

const _at = new THREE.Vector3();
const _to = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// Past NEAR_M from the eye the loose parts hold still; past FAR_M, or where neither it nor its shadow has been drawn for some frames, a
// body takes every third frame's step.
const NEAR_M = 24;
const DETAIL_M = 20; // past it a baked body draws its far copy; its shadow always does
const FAR_M = 48;
const UNSEEN = 4;
// Faster than anything runs: a body that was put somewhere else did not run there.
const FASTEST_MPS = 26;
// How near something has to be for a body to watch it: a neighbour greets you, a hunter never takes its eyes off you.
const WATCH_M = 9;
const HUNT_M = 26;
/** What a friendly body with clips of its own does: its joy at a pat for as long as that lasts, and what it does by itself (a hen's pecking). */
function petPose(inst: CharacterInstance, entity: Owner, wnow: number) {
  const { joy } = inst.folk, { happyUntil = 0 } = entity;
  const glad = !!joy && happyUntil > wnow, clip = glad ? 'joy' : (entity.plays ?? entity.does ?? '') as FolkClip, act = (inst.folk as Partial<Record<string, typeof joy>>)[clip];
  if (!act) return null;
  const ms = act.getClip().duration * 1000;
  inst.pose.clip = clip;
  inst.pose.t = (Math.max(0, glad ? wnow : wnow - (entity.playsFrom ?? 0)) % ms) / ms;
  return inst.pose;
}

/** How far off the nearest player is, metres. */
function nearest(at: THREE.Vector3): number {
  let far = Infinity;
  for (const p of players()) if (p.alive) far = Math.min(far, Math.hypot(p.x - at.x, p.z - at.z));
  return far;
}

/** A mesh's glow, lifted so that its own mean colour stands `margin` over the bloom threshold. */
function glowGain(mesh: Skinned, margin = 1.25) {
  const c = mesh.geometry.getAttribute('color');
  if (!c) return 1;
  const mean = new THREE.Color(0, 0, 0);
  for (let i = 0; i < c.count; i++) { mean.r += c.getX(i); mean.g += c.getY(i); mean.b += c.getZ(i); }
  mean.multiplyScalar(1 / c.count);
  return Math.min(6, (BLOOM_THRESHOLD * margin) / Math.max(0.02, linearLuminance(mean)));
}

/** How bright a heart of ore glows while it sleeps. */
const ASLEEP = 0.16, SHUT = 0.015, OUT = 0.07, DOZE = 0.4;
// What a blood monster's glow is lifted by: its map is painted in ember colours, whose red is about 0.6 of full.
const BLOOD_LIFT = 1.7;

const ALLY_TINT = '#B9FFE2'; // a bound ally's coat, washed with the bind's jade
const ALLY_GLOW = new THREE.Color('#3DFFB0');

/** One mesh of it as it is drawn: how much a baked body's glow map is lifted, and the light of a part that is all glow. */
type Part = CharacterInstance['meshes'][number] & { sphere: THREE.Sphere; drawn: () => void; shaded: () => void; lift?: number; glow?: THREE.Color };
interface Props { gltf: GLTF; motion?: Motion | null; entity?: Owner | null; look?: OwnLook }

export const CharacterBody = React.memo(({ gltf, motion = null, entity = null, look }: Props) => {
  const inst = useMemo(() => {
    const i = makeCharacterInstance(gltf, motion) as Omit<CharacterInstance, 'meshes'> & { meshes: Part[]; body: Skinned; box: THREE.Box3; far?: boolean; unseen: number; shine?: THREE.Color }; // finished below
    // Only bones are left in it, and the renderer walks what is visible in every pass: some 700 joints on a full night.
    i.root.visible = false;
    i.unseen = 0;
    // The meshes are drawn below, in materials of this body's own; their bones stay in the copied tree.
    for (const m of i.meshes) {
      m.mesh.removeFromParent();
      const g = m.mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const { center, radius } = g.boundingSphere!;
      // One generous sphere for the life of the body: left null, three skins every vertex on the CPU to find it.
      m.sphere = new THREE.Sphere(center.clone(), radius * 1.7 + 0.4);
      const geometry = m.mesh.geometry;
      m.drawn = () => { i.unseen = 0; drawAs(geometry, i.far ? 'far' : 'near'); };
      m.shaded = () => { i.unseen = 0; drawAs(geometry, 'far'); };
      if (m.part !== 'glow') m.lift = Math.min(6, (BLOOM_THRESHOLD * 1.25) / Math.max(0.05, gltf.scene.userData.glow || 1));
      else i.shine = m.glow = new THREE.Color(1, 1, 1).multiplyScalar(glowGain(m.mesh));
    }
    i.body = i.meshes.find((m) => m.part === 'body')!.mesh;
    if (!i.body.geometry.boundingBox) i.body.geometry.computeBoundingBox();
    i.box = i.body.geometry.boundingBox!;
    if (entity) showsAs(entity, i.root, () => i.recorded?.body.clip?.name ?? null);
    return i;
  }, [gltf, motion, entity]);
  const rootRef = useRef<THREE.Group>(null);
  const crustRef = useRef<THREE.SkinnedMesh>(null);
  const realRef = useRef<(Skinned | null)[]>([]), glowRef = useRef<THREE.MeshBasicMaterial>(null), lit = useRef(entity?.missionSleeps ? ASLEEP : 1);
  const ally = !!(entity?.isAlly || entity?.isCompanion || entity?.isResident);
  const bound = ally && !entity.hybridId && !isCreatureType(entity.type); // a creature that befriends you keeps its own colours, and a hybrid is made in the bind's
  const blood = !ally && isBloodRank(entity?.elite);
  const rank = (!ally && entity?.elite) || null;
  const follows = !!entity?.follows || (ally && !entity.isNPC && !entity.isResident), lies = follows || liesDown(entity?.type, !!entity?.isResident);
  const turn = entity?.starlit ? starlitTurn(entity.type ?? '') : 0;
  const own = ally || rank ? undefined : look; // a bound one and a lord have colours that say so
  const gear = useGear(RANK, !!rank), worn = useMemo(() => (rank && gear ? rankWear(inst.body, rank, gear) : null), [inst, rank, gear]);
  useLayoutEffect(() => { if (entity) entity.bodyTop = drawnTop(inst.body, worn); }, [entity, inst, worn]);
  useLayoutEffect(() => {
    const seen = () => { inst.unseen = 0; };
    const leave = inst.meshes.map(({ mesh, sphere }, i) => {
      const drawn = realRef.current[i];
      return drawn ? joinCrowd({ mesh: drawn, root: rootRef.current!, sphere, like: mesh.material, dye: turn ? -turn : own?.dye, seen }) : null;
    });
    return () => { for (const l of leave) l?.(); for (const { mesh } of inst.meshes) mesh.skeleton.dispose(); }; // the card holds its bones as a picture
  }, [inst]);
  const me = useRef<Memory>({ x: NaN, z: NaN, mps: 0, vx: 0, vz: 0, skipped: 0, frame: 0, crusted: false, fresh: true, thin: 0 }).current, mind = useRef(makeFolkMind()).current, calm = useRef(makeCalm()).current;

  const burn = (wnow: number, dt: number, fresh = false) => {
    if (!entity || entity.isNPC) return;
    // A heart of ore, or what burns in a monster's eyes, is an ember, or out, while it sleeps, flares as it wakes and as it is about to strike, and goes out with it. What a wild
    // creature carries is no eye that shuts: it glows low all night, and is found by it. Frost and water put out one who is fire himself (powers/states.ts), in the ice too.
    const want = entity.missionSleeps ? ASLEEP : entity.isAlly || entity.passive ? 1 : entity.does === 'sleep' ? (isCreatureType(entity.type) ? DOZE : SHUT) : entity.dyingUntil ? 0 : (entity.outUntil ?? 0) > wnow ? OUT : (entity.windupUntil ?? 0) > wnow ? 1.5 : 1, was = lit.current;
    lit.current += (want - was) * (fresh ? 1 : 1 - Math.exp(-dt * 3.5));
    if (Math.abs(lit.current - was) > 1e-4) {
      if (glowRef.current && inst.shine && !entity.isAlly) glowRef.current.color.copy(inst.shine).multiplyScalar(lit.current);
      realRef.current.forEach((mesh, k) => { const m = mesh?.material as THREE.MeshStandardMaterial | undefined; if (m?.emissiveMap) m.emissiveIntensity = (blood ? BLOOD_LIFT : inst.meshes[k].lift ?? 1) * lit.current; });
    }
  };
  useFrame((state, frameDelta) => {
    const root = rootRef.current;
    if (!root) return;
    let dt = worldDelta(frameDelta);
    root.getWorldPosition(_at);
    const eye = state.camera.position;
    const far = _at.distanceTo(eye);
    inst.far = far > DETAIL_M;
    if (follows) {
      const { min, max } = inst.box, { elements: m } = root.matrixWorld, k = Math.hypot(m[4], m[5], m[6]), r = Math.max(max.x - min.x, max.z - min.z) * k / 2;
      const thin = far > r + 8 && !me.thin ? 0 : thins(me.thin, !(entity as { carries?: unknown } | null)?.carries && inTheWay(state.camera as THREE.PerspectiveCamera, _to.set(_at.x, _at.y + (min.y + max.y) * k / 2, _at.z), r, useGameStore.getState().riftChoosing), realDelta(frameDelta));
      if (thin !== me.thin) { me.thin = thin; root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.userData.thin = thin; }); }
    }
    if (far < WHOLE_M) wantPictures(gltf);
    if (far > FAR_M || ++inst.unseen > UNSEEN) {
      me.skipped += dt;
      if (++me.frame % 3) return;
      dt = me.skipped;
    }
    me.skipped = 0;
    // Ground speed in world metres a world second: the patrol moves on the world clock, so a slowed world slows both.
    // Eased, because the drawn body closes on a 15 Hz authority and its raw speed ripples.
    if (dt > 0) {
      const first = Number.isNaN(me.x), dx = first ? 0 : _at.x - me.x, dz = first ? 0 : _at.z - me.z, k = Math.min(1, dt * 12);
      const raw = Math.hypot(dx, dz) / dt, most = Math.min(1, FASTEST_MPS / (raw || 1));
      me.mps += (raw * most - me.mps) * k;
      me.vx += ((dx / dt) * most - me.vx) * k;
      me.vz += ((dz / dt) * most - me.vz) * k;
      me.x = _at.x;
      me.z = _at.z;
      if (entity?.pace != null) { me.mps = entity.pace; me.vx = me.vz = 0; } // on a deck that sails: its speed over the sea is not its own
    }
    const person = inst.recorded?.life ? inst.recorded : null;
    if (person) {
      const { stands } = person, { elements: m } = root.matrixWorld;
      person.drawn = Math.atan2(m[8], m[10]);
      stands.x = _at.x; stands.y = feetOf({ position: _at }); stands.z = _at.z; stands.vx = me.vx; stands.vz = me.vz;
      stands.yaw = entity?.toward ?? entity?.rotation ?? person.drawn;
      stands.floor = far < DETAIL_M ? groundAt : undefined;
    }
    // Held where the player's blade met it, and by nobody else.
    if ((entity?.heldUntil ?? 0) > performance.now()) dt *= 0.03;
    const wnow = worldNow();
    if (isFrozen(entity, wnow) || heldByIce(entity, wnow)) { if (entity?.outUntil) burn(wnow, dt); return; } // ice holds the pose it was caught in
    // The entity is the mob's live record (read here, never subscribed): its stamps say which clip holds.
    if (crustRef.current) {
      const on = !!entity?.crusted;
      if (entity && me.crusted && !on) entity.crackedAt = wnow;
      me.crusted = on;
      crustRef.current.visible = on;
    }
    if (entity && lies) entity.does = !entity.isAggro ? stepCalm(calm, { id: entity.id ?? 0, t: leaderNow() / 1000, dt, night: useGameStore.getState().isDay === false, near: nearest(_at), mps: me.mps, sore: Math.min(performance.now() - (entity.lastHit || -Infinity), wnow - Math.max(entity.lastAttackTime || -Infinity, entity.happyUntil || -Infinity, entity.howlUntil || -Infinity)) / 1000, follows }) : null;
    else if (entity?.natural) entity.does = me.mps < 0.15 && dozes(entity as Mob, leaderNow() / 1000, wnow, useGameStore.getState().isDay === false) ? 'sleep' : null;
    const { fresh } = me;
    me.fresh = false;
    if (fresh && entity?.does === 'sleep') foundAsleep(inst);
    burn(wnow, dt, fresh);
    let pose = null, dying = false;
    const bend = bendIf(entity);
    if (entity && inst.felled?.step(entity, dt, bend, inst.bones)) {
      inst.flat.place(far < NEAR_M ? root.matrixWorld : null, dt, 0.25);
      return;
    }
    if (inst.crawling) dying = stepCrawlingCharacter(inst, inst.crawling, entity, dt, performance.now(), wnow, far < DETAIL_M ? groundAt : null);
    else if (inst.recorded) {
      if (entity && (entity.isNPC || entity.type === 'villager')) stepFolk(mind, inst.recorded.body, { met: !!entity.met, stops: !!entity.isNPC, standing: me.mps < 0.1, doing: entity.doing, tells: (entity.speaksUntil ?? 0) > wnow, turning: !!person && Math.abs(wrap(person.stands.yaw - person.life!.yaw)) > 0.32, first: entity.first ?? entity.role === 'smith', clock: leaderNow(), plays: entity.plays, playsFrom: entity.playsFrom }, wnow);
      const { body } = inst.recorded, move = body.clip, was = move ? body.ms : -1;
      dying = stepRecordedCharacter(inst, inst.recorded, entity, dt, me.mps, performance.now(), wnow);
      if (entity?.isNPC) soundOfWork(entity.role ?? entity.id, body, body.clip === move ? was : -1, _at);
    } else {
      pose = combatPose(entity, performance.now(), wnow, inst.strikeMs, inst.pose, inst.hitMs);
      if (!pose && (entity?.happyUntil || entity?.plays || entity?.does)) pose = petPose(inst, entity, wnow);
      stepCharacter(inst, dt, me.mps, pose);
      dying = pose?.clip === 'death';
    }
    if (bend && !bend.still) { bend.step(dt, realDelta(frameDelta)); bend.lay(inst.bones, 1, !!inst.recorded); }
    if (far > FAR_M) { inst.flat.place(null, dt); return; }
    const now = inst.recorded?.body.clip?.name, asleep = pose?.clip === 'sleep' || pose?.clip === 'roost' || now === 'sleep' || now === 'lieDown' || !!inst.crawling && entity?.does === 'sleep';
    const watching = !dying && entity && far < (entity.isAggro && !entity.isResident ? HUNT_M : WATCH_M) && now !== 'work' && now !== 'graze' && pose?.clip !== 'graze' && !asleep;
    const to = watching ? root.worldToLocal(_to.copy(eyeOf(state.camera).position)) : null;
    // A person's own back and neck go round to what they are to face, before their feet (motion/life.ts).
    if (to && person) to.applyAxisAngle(UP, -person.root.rotation.y - 0.95 * wrap(person.stands.yaw - person.life!.yaw));
    lookAt(inst, dt, to, inst.headY, dying ? 0.8 : asleep ? 1 : 0);
    if (inst.gaze) speak(inst.gaze, !dying && (entity?.speaksUntil ?? 0) > wnow ? wnow / 1000 : null);
    inst.flat.place(far < NEAR_M ? root.matrixWorld : null, dt, dying ? 0.25 : 1);
  });

  return (
    // name: what a test or the lookbook finds an authored body by
    <group ref={rootRef} name="character-body">
      <primitive object={inst.root} />
      {BURNS[inst.body.name] && <Burning mesh={inst.body} fire={BURNS[inst.body.name]} lit={lit} turn={turn} me={me} />}
      {turn > 0 && <Starlight size={MOB_TYPES[entity!.type!]?.bodySize ?? [1, 1, 1]} />}
      {worn && <RankWear mesh={inst.body} worn={worn} gear={gear!} />}
      {blood && entity?.elite === 'bloodlord' && <LordMist entity={entity} />}
      {inst.meshes.map(({ mesh, part, sphere, lift, glow, drawn, shaded }, i) => (part === 'glow' ? (
        <skinnedMesh
          key={mesh.name}
          name={mesh.name}
          geometry={mesh.geometry}
          skeleton={mesh.skeleton}
          boundingSphere={sphere}
          onUpdate={(m) => FlatBones.wear(m, mesh.skeleton, mesh.bindMatrix)}
        >
          <BodyGlowMaterial ref={glowRef} vertexColors={!bound} color={bound ? ALLY_GLOW : glow} />
        </skinnedMesh>
      ) : (
        <skinnedMesh
          key={mesh.name}
          name={mesh.name}
          geometry={mesh.geometry}
          skeleton={mesh.skeleton}
          boundingSphere={sphere}
          ref={(o) => { realRef.current[i] = o as Skinned | null; if (part === 'crust') crustRef.current = o; }}
          castShadow
          receiveShadow
          onBeforeRender={drawn}
          onBeforeShadow={shaded}
          onUpdate={(m) => FlatBones.wear(m, mesh.skeleton, mesh.bindMatrix)}
        >
          <MobRealMaterial like={mesh.material} vertexColors={!!mesh.geometry.getAttribute('color')} color={bound ? ALLY_TINT : blood ? BLOOD_COAT : own?.wash ?? '#ffffff'} emissive={bound ? ALLY_GLOW : blood ? bloodGlow(entity?.type ?? '') : '#ffffff'} emissiveIntensity={blood ? BLOOD_LIFT : lift} />
        </skinnedMesh>
      )))}
    </group>
  );
});

/** Load the model at `url`: the glTF, its recorded moves where it has them (motion/recordings.ts), and this component to draw it (render/characterModels.js caches the pair). */
export async function loadCharacter(url: string, rank?: Rank) {
  const ore = heartOfUrl(url);
  if (ore) {
    const [golem, motion] = await Promise.all([loadCharacterModel(golemOfUrl(url)), recordingOf(WARDEN_MODEL_URL)]);
    if (!golem) throw new Error('no golem to make it of');
    return { gltf: oreheartOf(golem.gltf, ore), motion: motion && heartMoves(motion), crawls: false, Body: CharacterBody };
  }
  const [gltf, motion] = await Promise.all([loadModel(url, rank), recordingOf(url)]);
  return { gltf: foldFar(gltf), motion, crawls: canCrawl(gltf.scene), Body: CharacterBody };
}
