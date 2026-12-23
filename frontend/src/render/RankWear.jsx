// RankWear.jsx — what a mob's rank puts on it (night/eliteLook.js), and the one small mesh each piece of it is.
//
// A box mob draws its pieces in its own frame (render/MobModel.jsx). An authored body (render/CharacterBody.jsx) is another
// size and turns its head, so its pieces are laid out on the model's own measured head and chest, and each hangs from that
// bone: a crest sits on the skull it belongs to and follows it.
import React, { useMemo } from 'react';
import { createPortal } from '@react-three/fiber';
import * as THREE from 'three';
import { Outlines } from './Outlines.jsx';
import { MobToonMaterial } from './MobToonMaterial';
import { OUTLINE } from './characterStyle';
import { featureColor } from '../game/mobFeatures.js';
import { crestGlow, rankFeatures } from '../night/eliteLook.js';

/** One feature box of a mob, or a crystal in its place; `coat` is the body's colour. What a rank adds casts no shadow: each
 *  piece is small, and would add a draw to the shadow map. */
export function MobFeature({ f, coat, outline }) {
  return (
    <mesh castShadow={!f.elite} receiveShadow position={f.pos} rotation={f.rot || [0, 0, 0]} scale={f.shard ? f.box : 1}>
      {f.shard ? <octahedronGeometry args={[0.5, 0]} /> : <boxGeometry args={f.box} />}
      <MobToonMaterial color={featureColor(f.tone, coat)} emissive={crestGlow(f.tone)} emissiveIntensity={f.shard ? 0.35 : 0.6} />
      {outline && <Outlines thickness={OUTLINE.mob.thickness} color={OUTLINE.color} toneMapped={false} />}
    </mesh>
  );
}

const HEAD = new Set(['head', 'hood']);
const CHEST = new Set(['chest', 'spine3', 'spine']); // the first of these a rig has
const SKULL = 0.85; // this share of a head's vertices stand under its skull's top; the rest are spikes, which a crown sits among
const measured = new WeakMap();
const _v = new THREE.Vector3();

/** The rest-pose box of the vertices `mesh` hangs mainly from a bone in `names`, in the body's frame; their heights are
 *  added to `ys`. */
function boneBox(mesh, names, ys = null) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const box = new THREE.Box3();
  for (let i = 0; i < position.count; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, best)) best = k;
    if (!names.has(mesh.skeleton.bones[skinIndex.getComponent(i, best)]?.name)) continue;
    box.expandByPoint(_v.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix));
    ys?.push(_v.y);
  }
  return box;
}

/** PURE. An authored body's head and chest in the dims night/eliteLook.js lays a rank out by, or null for a rig without
 *  them. Measured once a model: every copy of it shares its geometry. */
export function wearDims(mesh) {
  let d = measured.get(mesh.geometry);
  if (d !== undefined) return d;
  const names = mesh.skeleton.bones.map((b) => b.name);
  const chestBone = [...CHEST].find((n) => names.includes(n));
  const ys = [];
  const head = boneBox(mesh, HEAD, ys), chest = chestBone ? boneBox(mesh, new Set([chestBone])) : new THREE.Box3();
  const skullTop = ys.sort((a, b) => a - b)[Math.floor(ys.length * SKULL)];
  d = head.isEmpty() || chest.isEmpty() ? null : {
    chestBone,
    bodyW: chest.max.x - chest.min.x, bodyH: head.min.y, bodyD: 3 * ((head.min.z + head.max.z) / 2),
    headW: head.max.x - head.min.x, headH: skullTop - head.min.y, headD: head.max.z - head.min.z,
    chestTop: chest.max.y, chestW: chest.max.x - chest.min.x, chestBack: chest.min.z,
  };
  measured.set(mesh.geometry, d);
  return d;
}

/** A rank's pieces on an authored body: `mesh` is its body's skinned mesh, on its own copy of the bones. */
export function RankWear({ mesh, rank, coat, outline }) {
  const groups = useMemo(() => {
    const d = wearDims(mesh);
    if (!d) return [];
    const pieces = rankFeatures(rank, d);
    return [['head', 'head'], ['chest', d.chestBone]].map(([on, name]) => {
      const i = mesh.skeleton.bones.findIndex((b) => b.name === name);
      return { on, bone: mesh.skeleton.bones[i], rest: mesh.skeleton.boneInverses[i], pieces: pieces.filter((f) => f.on === on) };
    }).filter((g) => g.bone && g.pieces.length);
  }, [mesh, rank]);
  return groups.map(({ on, bone, rest, pieces }) => (
    <React.Fragment key={on}>
      {createPortal(
        // At rest the bone and `rest` cancel, so a piece stands where it was laid out in the body's frame.
        <group matrix={rest} matrixAutoUpdate={false}>
          {pieces.map((f, i) => <MobFeature key={i} f={f} coat={coat} outline={outline} />)}
        </group>,
        bone,
      )}
    </React.Fragment>
  ));
}
