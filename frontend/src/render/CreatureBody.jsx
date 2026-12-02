import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Outlines } from '@react-three/drei';
import * as THREE from 'three';
import { CREATURE_DEFS } from '../game/creatureRoster.js';
import { CREATURES } from '../game/creatures.js';
import { creatureArrays } from '../game/creatureShape.js';
import { worldDelta } from '../game/worldClock.js';
import { MobToonMaterial } from './MobToonMaterial';
import { OUTLINE } from './characterStyle';

// A roster creature's body (game/creatureRoster.js), drawn inside MobModel in place of the box mob, so it keeps every
// look the mob render has: the contact flash and edge, the flinch, the windup coil and the death dissolve. Its boxes are
// baked into one toon mesh and one glow mesh a creature type, built once and shared by every creature of that type, so
// a creature costs two draw calls (and two more for each spinning ring of the Orrery) whatever its box count.
const GEOMETRY = new Map();

function toGeometry(a) {
  if (!a) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(a.color, 3));
  g.setIndex(new THREE.BufferAttribute(a.index, 1));
  g.computeBoundingSphere();
  return g;
}

/** The shared geometry of creature `type`: { body: { toon, glow }, spinners }. Built on first use, kept for the session. */
export function creatureGeometry(type) {
  let geo = GEOMETRY.get(type);
  if (!geo) {
    const def = CREATURE_DEFS.find((d) => d.id === type);
    const a = creatureArrays(def);
    geo = {
      body: { toon: toGeometry(a.body.toon), glow: toGeometry(a.body.glow) },
      spinners: a.spinners.map((s) => ({ p: s.p, r: s.r, spin: s.spin, toon: toGeometry(s.toon), glow: toGeometry(s.glow) })),
    };
    GEOMETRY.set(type, geo);
  }
  return geo;
}

function Meshes({ toon, glow, outline }) {
  return (
    <>
      {toon && (
        <mesh geometry={toon} castShadow receiveShadow>
          <MobToonMaterial color="#ffffff" vertexColors />
          {outline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
        </mesh>
      )}
      {glow && (
        <mesh geometry={glow}>
          <meshBasicMaterial vertexColors toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

export const CreatureBody = React.memo(({ type, outline }) => {
  const geo = useMemo(() => creatureGeometry(type), [type]);
  const scale = CREATURES[type].scale;
  const spinRefs = useRef([]);

  useFrame((_, frameDelta) => {
    if (!geo.spinners.length) return;
    const dt = worldDelta(frameDelta);
    geo.spinners.forEach((s, i) => { const g = spinRefs.current[i]; if (g) g.rotation.y += s.spin * dt; });
  });

  return (
    <group scale={scale}>
      <Meshes toon={geo.body.toon} glow={geo.body.glow} outline={outline} />
      {geo.spinners.map((s, i) => (
        <group key={i} position={s.p} rotation={s.r}>
          <group ref={(el) => { spinRefs.current[i] = el; }}>
            <Meshes toon={s.toon} glow={s.glow} outline={outline} />
          </group>
        </group>
      ))}
    </group>
  );
});
