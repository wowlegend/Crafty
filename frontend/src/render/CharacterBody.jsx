import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Outlines } from './Outlines.jsx';
import { MobToonMaterial } from './MobToonMaterial';
import { OUTLINE } from './characterStyle';
import { BLOOM_THRESHOLD, linearLuminance } from './hdrGain.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { combatPose, lookAt, makeCharacterInstance, stepCharacter, swing } from './characterInstance.js';
import { isFrozen } from '../game/frost.js';
import { useShadersBuilt } from './useShadersBuilt.js';
import { RankWear } from './RankWear.jsx';
import { BLOOD_COAT, BLOOD_EYE, BLOOD_GLOW } from './mobTones.js';
import { isBloodRank } from '../game/eliteRank.js';

// An authored character body (render/characterModels.js), drawn inside MobModel in place of the box body, so it keeps
// every look the mob render writes into its materials: the contact flash and edge, the flinch, the fade of a corpse. The
// skinned meshes wear the mobs' toon material, lit by their painted vertex colour; the body also wears the ink outline,
// which follows the skin, and the face paint does not. What glows (eyes, embers) is drawn unlit in its own painted
// colour, lifted over the bloom threshold. Its bones come from the model's own copy (one for each mounted character):
// they stand, walk or run by how fast the body moves over the ground, take a fight's clips from the stamps on its
// `entity`, turn the head to whoever it watches, and swing its loose parts (render/springBones.js). This module is a lazy
// chunk with three's GLTFLoader: render/characterModels.js fetches it with the first model (loadCharacter). It shows once
// its shaders are built (render/useShadersBuilt.js) and then calls `onReady`, so MobModel keeps the box drawn until then.
const _at = new THREE.Vector3();
const _to = new THREE.Vector3();

// Past NEAR_M from the eye the loose parts hold still; past FAR_M a body takes every third frame's step.
const NEAR_M = 24;
const FAR_M = 48;
// How near something has to be for a body to watch it: a neighbour greets you, a hunter never takes its eyes off you.
const WATCH_M = 9;
const HUNT_M = 26;
// A neighbour who has gone unvisited this long, in world ms, waves when you come up.
const WAVE_AGAIN_MS = 45_000;

/** What a neighbour's body does of its own accord: a wave as you come up, its trade while it stands at its post alone. */
function folkPose(inst, me, entity, wnow, standing) {
  const { wave, work } = inst.folk;
  if (entity.met && !me.met && wave && !(wnow - me.waved < WAVE_AGAIN_MS)) me.waved = wnow;
  me.met = !!entity.met;
  if (wave && wnow >= me.waved) {
    const t = (wnow - me.waved) / (wave.getClip().duration * 1000);
    if (t < 1) { inst.pose.clip = 'wave'; inst.pose.t = t; return inst.pose; }
  }
  if (!work || !standing || entity.met) { me.standing = wnow; return null; }
  if (wnow - me.standing < 1500) return null;
  const s = work.getClip().duration * 1000;
  inst.pose.clip = 'work';
  inst.pose.t = ((wnow - me.standing - 1500) % s) / s;
  return inst.pose;
}

/** A mesh's glow, lifted so that its own mean colour stands `margin` over the bloom threshold. */
function glowGain(mesh, margin = 1.25) {
  const c = mesh.geometry.getAttribute('color');
  if (!c) return 1;
  const mean = new THREE.Color(0, 0, 0);
  for (let i = 0; i < c.count; i++) { mean.r += c.getX(i); mean.g += c.getY(i); mean.b += c.getZ(i); }
  mean.multiplyScalar(1 / c.count);
  return Math.min(6, (BLOOM_THRESHOLD * margin) / Math.max(0.02, linearLuminance(mean)));
}

const EYES_VERTS = 200; // a pair of eyes is under a hundred vertices; an ember husk's cracks are a thousand
const bloodGlow = (mesh) => (mesh.geometry.getAttribute('position').count > EYES_VERTS ? BLOOD_GLOW : BLOOD_EYE);

const ALLY_TINT = '#B9FFE2'; // a bound ally's coat, washed with the bind's jade
const ALLY_GLOW = new THREE.Color('#3DFFB0');

export const CharacterBody = React.memo(({ gltf, outline, eyes = true, entity = null, onReady }) => {
  const inst = useMemo(() => {
    const i = makeCharacterInstance(gltf);
    // The meshes are drawn below as JSX so they can wear the toon material; their bones stay in the copied tree.
    for (const m of i.meshes) {
      m.mesh.removeFromParent();
      const g = m.mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      // One generous sphere for the life of the body: left null, three skins every vertex on the CPU to find it.
      m.sphere = new THREE.Sphere(g.boundingSphere.center.clone(), g.boundingSphere.radius * 1.7 + 0.4);
      if (m.part === 'glow') m.glow = new THREE.Color(1, 1, 1).multiplyScalar(glowGain(m.mesh));
    }
    return i;
  }, [gltf]);
  const rootRef = useRef(null);
  const built = useShadersBuilt(rootRef, inst, onReady, gltf);
  const me = useRef({ x: NaN, z: NaN, mps: 0, met: false, waved: -Infinity, standing: 0, skipped: 0, frame: 0 }).current;

  useFrame((state, frameDelta) => {
    const root = rootRef.current;
    if (!root) return;
    let dt = worldDelta(frameDelta);
    root.getWorldPosition(_at);
    const eye = state.camera.position;
    const far = _at.distanceTo(eye);
    if (far > FAR_M) {
      me.skipped += dt;
      if (++me.frame % 3) return;
      dt = me.skipped;
    }
    me.skipped = 0;
    // Ground speed in world metres a world second: the patrol moves on the world clock, so a slowed world slows both.
    // Eased, because the drawn body closes on a 15 Hz authority and its raw speed ripples.
    if (dt > 0) {
      const raw = Number.isNaN(me.x) ? 0 : Math.min(8, Math.hypot(_at.x - me.x, _at.z - me.z) / dt);
      me.mps += (raw - me.mps) * Math.min(1, dt * 12);
      me.x = _at.x;
      me.z = _at.z;
    }
    const wnow = worldNow();
    if (isFrozen(entity, wnow)) return; // ice holds the pose it was caught in
    // The entity is the mob's live record (read here, never subscribed): its stamps say which clip holds.
    let pose = combatPose(entity, performance.now(), wnow, inst.strikeMs, inst.pose, inst.hitMs);
    if (!pose && entity?.isNPC) pose = folkPose(inst, me, entity, wnow, me.mps < 0.1);
    stepCharacter(inst, dt, me.mps, pose);
    if (far > FAR_M) return;
    const dying = pose?.clip === 'death';
    const watching = !dying && entity && far < (entity.isAggro ? HUNT_M : WATCH_M) && !(pose?.clip === 'work');
    lookAt(inst, dt, watching ? root.worldToLocal(_to.copy(eye)) : null);
    if (far < NEAR_M) swing(inst, dt, dying ? 0.25 : 1);
  });

  const ally = !!(entity?.isAlly || entity?.isCompanion);
  const blood = !ally && isBloodRank(entity?.elite);
  return (
    // name: what a test or the lookbook finds an authored body by
    <group ref={rootRef} name="character-body" visible={built}>
      <primitive object={inst.root} />
      {entity?.elite && !ally && <RankWear mesh={inst.meshes.find((m) => m.part === 'body').mesh} rank={entity.elite} coat={entity.color} outline={outline} />}
      {inst.meshes.map(({ mesh, part, outline: inked, sphere, glow }) => (part === 'glow' ? (
        eyes && (
          <skinnedMesh
            key={mesh.name}
            name={mesh.name}
            geometry={mesh.geometry}
            skeleton={mesh.skeleton}
            boundingSphere={sphere}
            onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}
          >
            <meshBasicMaterial vertexColors={!ally && !blood} color={ally ? ALLY_GLOW : blood ? bloodGlow(mesh) : glow} />
          </skinnedMesh>
        )
      ) : (
        <skinnedMesh
          key={mesh.name}
          name={mesh.name}
          geometry={mesh.geometry}
          skeleton={mesh.skeleton}
          boundingSphere={sphere}
          castShadow={inked}
          receiveShadow
          onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}
        >
          <MobToonMaterial color={ally ? ALLY_TINT : blood ? BLOOD_COAT : '#ffffff'} vertexColors />
          {/* angle 0: the hull shares the body's own vertices and smooth normals, where creasing would copy them for every mob. */}
          {outline && inked && <Outlines angle={0} thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
        </skinnedMesh>
      )))}
    </group>
  );
});

/** Load the model at `url`: the glTF, and this component to draw it (render/characterModels.js caches the pair). */
export async function loadCharacter(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  return { gltf, Body: CharacterBody };
}
