import React, { type ComponentProps, useRef, useState, useLayoutEffect, useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import type { Outlines } from '@react-three/drei';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { materialReference, vec4, normalize, positionLocal, normalLocal, modelViewMatrix, cameraProjectionMatrix } from 'three/tsl';
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The ink outline for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer draws no ShaderMaterial, so drei's <Outlines> hull is
// written here again, its material as nodes: drei 10.7.9's default mode (screenspace=false), which pushes each vertex
// out along its clip-space normal by `thickness` pixels of the drawing buffer, back faces only. Only the WebGPU path
// imports this module (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

// One node graph for every outline: its values are read by material reference, which three points at the drawn
// material before each draw, so every outline in the scene shares one program instead of compiling its own.
const ref = (name: string, type: string): unknown => materialReference(`uniforms.${name}.value`, type);
const THICKNESS = ref('thickness', 'float') as Float, SIZE = ref('size', 'vec2') as Vec2, COLOUR = ref('color', 'color') as Vec3, OPACITY = ref('opacity', 'float') as Float;
const clipPosition = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(positionLocal, 1));
const clipNormal = cameraProjectionMatrix.mul(modelViewMatrix).mul(vec4(normalLocal, 0));
const offset = normalize(clipNormal.xy).mul(THICKNESS).div(SIZE).mul(clipPosition.w).mul(2);
const OUTLINE_VERTEX = vec4(clipPosition.xy.add(offset), clipPosition.zw);
const OUTLINE_COLOUR = vec4(COLOUR, OPACITY);

/**
 * The outline's node material. Its values are `material.uniforms`, under drei's names and in a classic material's
 * shape, which the feedback grammar, the dev bridge and the gauntlets' form tint find and write as they do drei's.
 */
export function createOutlineNodeMaterial() {
  const material = Object.assign(new MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false }), {
    uniforms: {
      color: { value: new THREE.Color('black') },
      opacity: { value: 1 },
      thickness: { value: 0.05 },
      size: { value: new THREE.Vector2() },
    },
  });
  material.vertexNode = OUTLINE_VERTEX;
  material.colorNode = OUTLINE_COLOUR;
  material.name = 'ink outline (node)';
  // Nothing wears a black line at rest (Kevin, 2026-12-23). A mob's hull shows only while it says something: a blow coming
  // or a hit landing (render/feedbackGrammar.js applyMobLook).
  material.visible = false;
  return material;
}

/**
 * drei's <Outlines>, as the game uses it, on the node material: a group placed in the outlined mesh holds a hull mesh
 * on the parent's geometry with its normals creased at `angle` (an instanced hull shares the parent's instance matrix, a
 * skinned hull its skeleton).
 */
export function NodeOutlines({
  color = 'black', opacity = 1, transparent = false, toneMapped = true, polygonOffset = false, polygonOffsetFactor = 0,
  renderOrder = 0, thickness = 0.05, angle = Math.PI, ...props
}: ComponentProps<typeof Outlines>) {
  const ref = useRef<THREE.Group>(null);
  const [material] = useState(createOutlineNodeMaterial);
  const { gl } = useThree();
  const last = useRef<{ angle: number; geometry: THREE.BufferGeometry | null }>({ angle: 0, geometry: null });

  useLayoutEffect(() => {
    const group = ref.current;
    const parent = group?.parent;
    if (!group || !(parent instanceof THREE.Mesh)) return;
    if (last.current.angle === angle && last.current.geometry === parent.geometry) return;
    last.current = { angle, geometry: parent.geometry };
    const old = group.children[0] as THREE.Mesh | undefined;
    if (old) {
      if (angle) old.geometry.dispose();
      group.remove(old);
    }
    const geometry = angle ? toCreasedNormals(parent.geometry, angle) : parent.geometry;
    let mesh: THREE.Mesh;
    if (parent instanceof THREE.InstancedMesh) {
      const each = new THREE.InstancedMesh(geometry, material, parent.count);
      each.instanceMatrix = parent.instanceMatrix;
      mesh = each;
    } else if (parent instanceof THREE.SkinnedMesh) {
      // A skinned parent (a hub NPC's authored body): the hull rides the same bones, so it follows the pose.
      const skinned = new THREE.SkinnedMesh(geometry, material);
      skinned.bindMode = parent.bindMode;
      skinned.bind(parent.skeleton, parent.bindMatrix);
      mesh = skinned;
    } else {
      mesh = new THREE.Mesh(geometry, material);
    }
    // The hull lies on its parent, so neither it nor its group has a matrix of its own to build each frame.
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    group.matrixWorldNeedsUpdate = true;
  });

  useLayoutEffect(() => {
    const mesh = ref.current?.children[0];
    if (!mesh) return;
    mesh.renderOrder = renderOrder;
    const u = material.uniforms;
    u.thickness.value = thickness;
    u.color.value.set(color as THREE.ColorRepresentation);
    u.opacity.value = opacity;
    gl.getDrawingBufferSize(u.size.value);
    Object.assign(material, { transparent, toneMapped, polygonOffset, polygonOffsetFactor });
  });

  useEffect(() => {
    const group = ref.current;
    return () => {
      const mesh = group?.children[0] as THREE.Mesh | undefined;
      if (group && mesh) {
        if (last.current.angle) mesh.geometry.dispose();
        group.remove(mesh);
      }
      material.dispose();
    };
  }, [material]);

  return <group ref={ref} matrixAutoUpdate={false} {...props} />;
}
