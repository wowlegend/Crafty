import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Motion } from '../motion/pack.ts';
import type { HoundMind } from '../pets/HoundBody.tsx';
import type { Fighter } from './recorded.ts';
import { Outlines } from './Outlines.tsx';
import { MobToonMaterial } from './MobToonMaterial.tsx';
import { BodyGlowMaterial, MobRealMaterial } from './MobRealMaterial.tsx';
import { WEBGPU } from './rendererBackend.ts';
import { skyLevel } from './skyLight.js';
import { OUTLINE } from './characterStyle.ts';
import { BLOOM_THRESHOLD, linearLuminance } from './hdrGain.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadModel } from './modelLoader.ts';
import { leaderNow, realDelta, worldDelta, worldNow } from '../game/worldClock.ts';
import { combatPose, drawAs, foldFar, lookAt, makeCharacterInstance, stepCharacter, stepCrawlingCharacter, stepRecordedCharacter, type CharacterInstance, type Skinned } from './characterInstance.ts';
import { FlatBones } from './flatBones.ts';
import { isFrozen } from '../game/frost.ts';
import { feetOf } from '../combat/blowPath.ts';
import { heldByIce } from '../game/freeze.ts';
import { groundAt } from '../motion/ground.ts';
import { bendIf } from '../fight/playerFight.ts';
import { fightLook } from '../fight/fightView.ts';
import { eyeOf } from './playerEye.ts';
import { showsAs } from '../fight/seen.ts';
import { canCrawl } from './crawling.ts';
import { isCreatureType } from '../game/creatureIds.ts';
import { recordingOf } from '../motion/recordings.ts';
import { makeFolkMind, stepFolk } from './folk.ts';
import { useShadersBuilt } from './useShadersBuilt.js';
import { RankWear, drawnTop, rankWear } from './RankWear.tsx';
import { LordMist } from './LordMist.tsx';
import { BLOOD_COAT, bloodGlow } from './rankPieces.ts';
import { isBloodRank } from '../game/eliteRank.ts';
import { joinCrowd } from './crowdMembers.ts';
import { WARDEN_MODEL_URL } from './characterModels.ts';
import { heartOfUrl } from './heartUrl.ts';
import { heartMoves, oreheartOf } from './oreheart.ts';

// An authored character body (render/characterModels.ts), drawn inside MobModel in place of the box body, so it keeps
// every look the mob render writes into its materials: the contact flash and edge, the flinch, the fade of a corpse. A mesh
// with baked maps wears the realistic material (render/MobRealMaterial.tsx) and no ink. The other skinned meshes wear the
// mobs' toon material, lit by their painted vertex colour; the body also wears the ink outline, which follows the skin, and
// the face paint does not. What glows (eyes, embers) is drawn unlit in its own painted
// colour, lifted over the bloom threshold. Its bones come from the model's own copy (one for each mounted character):
// they stand, walk or run by how fast the body moves over the ground, take a fight's clips from the stamps on its
// `entity`, turn the head to whoever it watches, and swing its loose parts (render/springBones.ts). This module is a lazy
// chunk with three's GLTFLoader: render/characterModels.ts fetches it with the first model (loadCharacter). It shows once
// its shaders are built (render/useShadersBuilt.js) and then calls `onReady`, so MobModel keeps the box drawn until then.
/** Whose body it is: a creature's live record, or the stamps of a hound, which is no creature. */
type Owner = Fighter & HoundMind;
/** What a body remembers between frames. */
interface Memory { x: number; z: number; mps: number; vx: number; vz: number; skipped: number; frame: number; crusted: boolean; veil: number }

const _at = new THREE.Vector3();
const _to = new THREE.Vector3();
const _ray = new THREE.Ray(), _box = new THREE.Box3(), _hit = new THREE.Vector3();

/** This body stands between the lens at `eye` and the hero, whose own eye is at `head`. */
function hides(root: THREE.Object3D, box: THREE.Box3, eye: THREE.Vector3, head: THREE.Vector3) {
  _ray.origin.copy(root.worldToLocal(_to.copy(eye)));
  const to = root.worldToLocal(_to.set(head.x, head.y - 0.45, head.z)), far = to.distanceTo(_ray.origin);
  _ray.direction.copy(to).sub(_ray.origin).divideScalar(far || 1);
  _box.copy(box).expandByScalar(0.12);
  return _box.containsPoint(_ray.origin) || !!_ray.intersectBox(_box, _hit) && _hit.distanceTo(_ray.origin) < far - 0.25;
}
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** How much of a companion is left to see there. */
const VEILED = 0.16;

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
/** What a pet does about its player: its joy at a pat for as long as that lasts, and the howl that calls the lightning. */
function petPose(inst: CharacterInstance, entity: Owner, wnow: number) {
  const { joy, howl } = inst.folk, { howlUntil = 0, happyUntil = 0 } = entity;
  if (howl && howlUntil > wnow) {
    inst.pose.clip = 'howl';
    inst.pose.t = Math.max(0, 1 - (howlUntil - wnow) / (howl.getClip().duration * 1000));
    return inst.pose;
  }
  if (!joy || !(happyUntil > wnow)) return null;
  const ms = joy.getClip().duration * 1000;
  inst.pose.clip = 'joy';
  inst.pose.t = (wnow % ms) / ms;
  return inst.pose;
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

// The sky's share of a realistic body's light at noon, beside the world's own hemisphere and ambient light.
const SKY = 0.42;
/** How bright a heart of ore glows while it sleeps. */
const ASLEEP = 0.16;
// What a blood monster's glow is lifted by: its map is painted in ember colours, whose red is about 0.6 of full.
const BLOOD_LIFT = 1.7;

const ALLY_TINT = '#B9FFE2'; // a bound ally's coat, washed with the bind's jade
const ALLY_GLOW = new THREE.Color('#3DFFB0');

/** One mesh of it as it is drawn: how much a baked body's glow map is lifted, and the light of a part that is all glow. */
type Part = CharacterInstance['meshes'][number] & { sphere: THREE.Sphere; drawn: () => void; shaded: () => void; lift?: number; glow?: THREE.Color };
interface Props { gltf: GLTF; motion?: Motion | null; outline?: boolean; eyes?: boolean; entity?: Owner | null; onReady?: () => void }

export const CharacterBody = React.memo(({ gltf, motion = null, outline, eyes = true, entity = null, onReady }: Props) => {
  const inst = useMemo(() => {
    const i = makeCharacterInstance(gltf, motion) as Omit<CharacterInstance, 'meshes'> & { meshes: Part[]; body: Skinned; box: THREE.Box3; far?: boolean; unseen: number; shine?: THREE.Color }; // finished below
    // Only bones are left in it, and the renderer walks what is visible in every pass: some 700 joints on a full night.
    i.root.visible = false;
    i.unseen = 0;
    // The meshes are drawn below as JSX so they can wear the toon material; their bones stay in the copied tree.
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
      if (m.real) m.lift = Math.min(6, (BLOOM_THRESHOLD * 1.25) / Math.max(0.05, gltf.scene.userData.glow || 1));
      if (m.part === 'glow') i.shine = m.glow = new THREE.Color(1, 1, 1).multiplyScalar(glowGain(m.mesh));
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
  const ally = !!(entity?.isAlly || entity?.isCompanion);
  const bound = ally && !isCreatureType(entity.type); // a creature that befriends you keeps its own colours
  // On WebGL, which has no bodies that open before the lens (render/mobToonNodeMaterial.ts), the player's own thin out where they would hide
  // them, and one the lens stands in is not drawn. A hound has no id, being no creature.
  const own = !WEBGPU && (ally || !!entity && !('id' in entity));
  const blood = !ally && isBloodRank(entity?.elite);
  const rank = (!ally && entity?.elite) || null;
  const worn = useMemo(() => (rank ? rankWear(inst.body, rank) : null), [inst, rank]);
  useLayoutEffect(() => { if (entity) entity.bodyTop = drawnTop(inst.body, worn); }, [entity, inst, worn]);
  useLayoutEffect(() => {
    const seen = () => { inst.unseen = 0; };
    const leave = inst.meshes.map(({ mesh, real, part, sphere }, i) => {
      const drawn = realRef.current[i];
      return real && !own && part !== 'face' && drawn ? joinCrowd({ mesh: drawn, root: rootRef.current!, sphere, like: mesh.material, seen }) : null;
    });
    return () => { for (const l of leave) l?.(); };
  }, [inst, own]);
  // A rank's stuff is a program of its own: the first body to wear it builds before it shows, though its model has been seen.
  const built = useShadersBuilt(rootRef, inst, onReady, worn ?? (own ? gltf.scene : gltf)); // and so is one that can thin out
  const me = useRef<Memory>({ x: NaN, z: NaN, mps: 0, vx: 0, vz: 0, skipped: 0, frame: 0, crusted: false, veil: 0 }).current, mind = useRef(makeFolkMind()).current;

  useFrame((state, frameDelta) => {
    const root = rootRef.current;
    if (!root) return;
    let dt = worldDelta(frameDelta);
    root.getWorldPosition(_at);
    const eye = state.camera.position;
    const far = _at.distanceTo(eye);
    inst.far = far > DETAIL_M;
    // One whose body the picture's own eye stands in, behind the hero, is not drawn.
    if (built) root.visible = WEBGPU || !(fightLook.out > 0.5 && far < 8 && inst.box.distanceToPoint(root.worldToLocal(_to.copy(eye))) < (root.visible ? 0.2 : 0.45));
    if (own) {
      const want = fightLook.out > 0.5 && far < 12 && hides(root, inst.box, eye, eyeOf(state.camera).position) ? 1 : 0;
      if (want !== me.veil) {
        me.veil = Math.abs(want - me.veil) < 0.01 ? want : me.veil + (want - me.veil) * (1 - Math.exp(-realDelta(frameDelta) * (want ? 12 : 5)));
        root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.alphaHash) m.opacity = 1 - me.veil * (1 - VEILED); });
      }
    }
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
    if (isFrozen(entity, wnow) || heldByIce(entity, wnow)) return; // ice holds the pose it was caught in
    // The entity is the mob's live record (read here, never subscribed): its stamps say which clip holds.
    if (crustRef.current) {
      const on = !!entity?.crusted;
      if (entity && me.crusted && !on) entity.crackedAt = wnow;
      me.crusted = on;
      crustRef.current.visible = on;
    }
    for (const m of realRef.current) if (m) m.material.envMapIntensity = skyLevel.value * SKY;
    if (entity?.missionOre && glowRef.current && inst.shine) {
      // A heart of ore is an ember while it sleeps, flares as it wakes, and goes out with it.
      const want = entity.missionSleeps ? ASLEEP : entity.dyingUntil ? 0 : (entity.windupUntil ?? 0) > wnow ? 1.5 : 1;
      lit.current += (want - lit.current) * (1 - Math.exp(-dt * 3.5));
      glowRef.current.color.copy(inst.shine).multiplyScalar(lit.current);
    }
    let pose = null, dying = false;
    const bend = bendIf(entity);
    if (entity && inst.felled?.step(entity, dt, bend, inst.bones)) {
      inst.flat.place(far < NEAR_M ? root.matrixWorld : null, dt, 0.25);
      return;
    }
    if (inst.crawling) dying = stepCrawlingCharacter(inst, inst.crawling, entity, dt, performance.now(), wnow, far < DETAIL_M ? groundAt : null);
    else if (inst.recorded) {
      if (entity && (entity.isNPC || entity.type === 'villager')) stepFolk(mind, inst.recorded.body, { met: !!entity.met, stops: !!entity.isNPC, standing: me.mps < 0.1, doing: entity.doing, turning: !!person && Math.abs(wrap(person.stands.yaw - person.life!.yaw)) > 0.32, first: entity.role === 'smith', clock: leaderNow() }, wnow);
      dying = stepRecordedCharacter(inst, inst.recorded, entity, dt, me.mps, performance.now(), wnow);
    } else {
      pose = combatPose(entity, performance.now(), wnow, inst.strikeMs, inst.pose, inst.hitMs, inst.combat);
      if (!pose && (entity?.happyUntil || entity?.howlUntil)) pose = petPose(inst, entity, wnow);
      stepCharacter(inst, dt, me.mps, pose);
      dying = pose?.clip === 'death';
    }
    if (bend && !bend.still) { bend.step(dt, realDelta(frameDelta)); bend.lay(inst.bones, 1, !!inst.recorded); }
    if (far > FAR_M) { inst.flat.place(null, dt); return; }
    const watching = !dying && entity && far < (entity.isAggro ? HUNT_M : WATCH_M) && inst.recorded?.body.clip?.name !== 'work';
    const to = watching ? root.worldToLocal(_to.copy(eyeOf(state.camera).position)) : null;
    // A person's own back and neck go round to what they are to face, before their feet (motion/life.ts).
    if (to && person) to.applyAxisAngle(UP, -person.root.rotation.y - 0.95 * wrap(person.stands.yaw - person.life!.yaw));
    lookAt(inst, dt, to, inst.headY);
    inst.flat.place(far < NEAR_M ? root.matrixWorld : null, dt, dying ? 0.25 : 1);
  });

  return (
    // name: what a test or the lookbook finds an authored body by
    <group ref={rootRef} name="character-body" visible={built}>
      <primitive object={inst.root} />
      {worn && <RankWear mesh={inst.body} worn={worn} />}
      {blood && entity?.elite === 'bloodlord' && <LordMist entity={entity} />}
      {inst.meshes.map(({ mesh, part, real, outline: inked, sphere, lift, glow, drawn, shaded }, i) => (part === 'glow' ? (
        eyes && (
          <skinnedMesh
            key={mesh.name}
            name={mesh.name}
            geometry={mesh.geometry}
            skeleton={mesh.skeleton}
            boundingSphere={sphere}
            onUpdate={(m) => FlatBones.wear(m, mesh.skeleton, mesh.bindMatrix)}
          >
            <BodyGlowMaterial ref={glowRef} alphaHash={own} vertexColors={!bound} color={bound ? ALLY_GLOW : glow} />
          </skinnedMesh>
        )
      ) : (
        <skinnedMesh
          key={mesh.name}
          name={mesh.name}
          geometry={mesh.geometry}
          skeleton={mesh.skeleton}
          boundingSphere={sphere}
          ref={(o) => { if (real) realRef.current[i] = o as Skinned | null; if (part === 'crust') crustRef.current = o; }}
          castShadow={part !== 'face'}
          receiveShadow
          onBeforeRender={drawn}
          onBeforeShadow={shaded}
          onUpdate={(m) => FlatBones.wear(m, mesh.skeleton, mesh.bindMatrix)}
        >
          {real
            ? <MobRealMaterial alphaHash={own} like={mesh.material} vertexColors={!!mesh.geometry.getAttribute('color')} color={bound ? ALLY_TINT : blood ? BLOOD_COAT : '#ffffff'} emissive={bound ? ALLY_GLOW : blood ? bloodGlow(entity?.type ?? '') : '#ffffff'} emissiveIntensity={!eyes ? 0 : blood ? BLOOD_LIFT : lift} />
            : <MobToonMaterial alphaHash={own} color={bound ? ALLY_TINT : '#ffffff'} vertexColors />}
          {/* angle 0: the hull shares the body's own vertices and smooth normals, where creasing would copy them for every mob. */}
          {outline && inked && !real && <Outlines angle={0} thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
        </skinnedMesh>
      )))}
    </group>
  );
});

/** Load the model at `url`: the glTF, its recorded moves where it has them (motion/recordings.ts), and this component to draw it (render/characterModels.js caches the pair). */
export async function loadCharacter(url: string) {
  const ore = heartOfUrl(url);
  if (ore) {
    const [gltf, motion] = await Promise.all([loadModel(url), recordingOf(WARDEN_MODEL_URL)]);
    return { gltf: foldFar(oreheartOf(gltf, ore)), motion: motion && heartMoves(motion), crawls: false, Body: CharacterBody };
  }
  const [gltf, motion] = await Promise.all([loadModel(url), recordingOf(url)]);
  return { gltf: foldFar(gltf), motion, crawls: canCrawl(gltf.scene), Body: CharacterBody };
}
