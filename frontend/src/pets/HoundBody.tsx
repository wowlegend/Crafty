// A storm hound in the world: the pup at each of its three ages, and its mother. Each has a body of its own
// (scripts/art/sculpt/cast/_storm.py), drawn and moved as every sculpted body is (render/CharacterBody.jsx).
import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { casterMoved } from '../render/shadowSchedule.js';
import { characterModel, loadCharacterModel, STORM_MODEL_URLS, type CharacterModel } from '../render/characterModels.js';

const SHADOW_M = 80; // past the sun's shadow at any tier

export type HoundKind = keyof typeof STORM_MODEL_URLS;
/** Where a hound stands this frame: its feet and its heading. How fast it goes the body sees for itself. */
export interface HoundAt { x: number; y: number; z: number; yaw: number }
/** The stamps its clips read, on the world's clock: a bite, a pat, a howl. */
export interface HoundMind { lastAttackTime?: number; happyUntil?: number; howlUntil?: number }

/** `read` answers where it stands this frame, or null while it is not there. One that grows keeps its old body until the
 *  new one has loaded. */
export function HoundBody({ kind, read, mind = null }: { kind: HoundKind; read: () => HoundAt | null; mind?: HoundMind | null }) {
  const url = STORM_MODEL_URLS[kind];
  const root = useRef<THREE.Group>(null);
  const [model, setModel] = useState<CharacterModel | null>(() => characterModel(url));
  useEffect(() => {
    let on = true;
    loadCharacterModel(url).then((m) => { if (on && m) setModel(m); });
    return () => { on = false; };
  }, [url]);
  useFrame(({ camera }) => {
    if (!root.current) return;
    const at = read();
    root.current.visible = !!at;
    if (!at) return;
    root.current.position.set(at.x, at.y, at.z);
    root.current.rotation.y = at.yaw;
    if (camera.position.distanceTo(root.current.position) < SHADOW_M) casterMoved(root.current);
  });
  return <group ref={root} name="storm-hound">{model && <model.Body gltf={model.gltf} motion={model.motion} entity={mind} />}</group>;
}
