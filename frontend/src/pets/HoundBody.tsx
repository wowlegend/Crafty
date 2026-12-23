// HoundBody.jsx — a storm hound: the pup at each stage, and its mother. Until their own bodies come from the sculptors
// they wear the wolf's (render/models/mob-duskhound.glb), its coat turned storm grey and white and its eyes lightning
// blue. Its bones and gaits are render/characterInstance.js's, as every sculpted body's are.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { characterModel, loadCharacterModel, MOB_MODEL_URLS } from '../render/characterModels.js';
import { combatPose, makeCharacterInstance, stepCharacter } from '../render/characterInstance.js';
import { worldDelta, worldNow } from '../game/worldClock.js';

/** Where a hound stands this frame: its feet, its heading, how big it is and how fast it goes. */
export interface HoundAt {
  x: number; y: number; z: number;
  yaw: number;
  scale: number;
  mps: number;
  /** The stamps its fighting clips read. */
  entity?: { lastAttackTime?: number };
}
interface HoundProps { read: () => HoundAt | null }

const DARK = new THREE.Color('#2E62B8'), PALE = new THREE.Color('#F4F8FF');

/** The coat's painted colours, light kept and hue changed: one copy for every storm hound. */
let coats = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function coat(geometry: THREE.BufferGeometry) {
  let g = coats.get(geometry);
  if (g) return g;
  g = geometry.clone();
  const from = geometry.getAttribute('color');
  if (from) {
    let lo = Infinity, hi = 0;
    const lum = (i: number) => 0.3 * from.getX(i) + 0.6 * from.getY(i) + 0.1 * from.getZ(i);
    for (let i = 0; i < from.count; i++) { const l = lum(i); lo = Math.min(lo, l); hi = Math.max(hi, l); }
    const out = new Float32Array(from.count * 3), c = new THREE.Color();
    for (let i = 0; i < from.count; i++) {
      c.lerpColors(DARK, PALE, Math.min(1, ((lum(i) - lo) / (hi - lo || 1)) ** 0.55 * 1.05));
      c.toArray(out, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  }
  coats.set(geometry, g);
  return g;
}

/**
 * @param {{ read: () => ({ x, y, z, yaw, scale, mps, entity?, show? }) | null }} props `read` answers where it stands this
 *   frame (feet, yaw 0 facing +z) and how fast it goes; `entity` carries the stamps of a bite.
 */
export function HoundBody({ read }: HoundProps) {
  const url = MOB_MODEL_URLS.duskhound;
  const [model, setModel] = useState(() => characterModel(url));
  useEffect(() => {
    let on = true;
    if (!model) loadCharacterModel(url).then((m: { gltf: GLTF } | null) => { if (on) setModel(m); });
    return () => { on = false; };
  }, [model, url]);
  return model ? <Hound gltf={model.gltf} read={read} /> : null;
}

function Hound({ gltf, read }: HoundProps & { gltf: GLTF }) {
  const root = useRef<THREE.Group>(null);
  const inst = useMemo(() => {
    const i = makeCharacterInstance(gltf);
    i.root.visible = false; // only bones are left in it (render/CharacterBody.jsx)
    for (const m of i.meshes) {
      m.mesh.removeFromParent();
      const g = m.mesh.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      m.sphere = new THREE.Sphere(g.boundingSphere.center.clone(), g.boundingSphere.radius * 1.7 + 0.4);
      m.geometry = m.part === 'glow' ? g : coat(g);
    }
    return i;
  }, [gltf]);
  useFrame((_, delta) => {
    if (!root.current) return;
    const at = read();
    root.current.visible = !!at;
    if (!at) return;
    root.current.position.set(at.x, at.y, at.z);
    root.current.rotation.y = at.yaw;
    root.current.scale.setScalar(at.scale);
    // A big body covers the same ground in fewer strides.
    stepCharacter(inst, worldDelta(delta), at.mps / Math.max(0.6, at.scale), combatPose(at.entity ?? null, 0, worldNow(), inst.strikeMs, inst.pose, inst.hitMs));
  });
  return (
    <group ref={root} name="storm-hound">
      <primitive object={inst.root} />
      {inst.meshes.map(({ mesh, part, geometry, sphere }) => (
        <skinnedMesh key={mesh.name} geometry={geometry} skeleton={mesh.skeleton} boundingSphere={sphere} castShadow={part === 'body'} receiveShadow
          onUpdate={(m) => m.bind(mesh.skeleton, mesh.bindMatrix)}>
          {part === 'glow' ? <meshBasicMaterial color="#8FE0FF" toneMapped={false} /> : <meshStandardMaterial vertexColors roughness={0.92} />}
        </skinnedMesh>
      ))}
    </group>
  );
}
