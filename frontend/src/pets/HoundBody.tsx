// A storm hound in the world: the pup at each of its three ages, and its mother. Each has a body of its own
// (scripts/art/sculpt/cast/_storm.py), drawn and moved as every sculpted body is (render/CharacterBody.tsx).
import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { OwnLook } from '../render/ownLook.ts';
import { characterModel, loadCharacterModel, STORM_MODEL_URLS, type CharacterModel } from '../render/characterModels.js';

export type HoundKind = keyof typeof STORM_MODEL_URLS;
/** Where a hound stands this frame: its feet and its heading. How fast it goes the body sees for itself. */
export interface HoundAt { x: number; y: number; z: number; yaw: number }
/** The stamps its clips read, on the world's clock: a bite, a pat, a howl; and a move that goes on where it stands (a hen's pecking), since when. */
export interface HoundMind { lastAttackTime?: number; happyUntil?: number; howlUntil?: number; plays?: string | null; playsFrom?: number }

/** `read` answers where it stands this frame, or null while it is not there. One that grows keeps its old body until the
 *  new one has loaded. */
export function HoundBody({ kind, ...rest }: { kind: HoundKind; read: () => HoundAt | null; mind?: HoundMind | null }) {
  return <PetBody name="storm-hound" url={STORM_MODEL_URLS[kind]} {...rest} />;
}

/** Any small body that goes where it is told, by its model. */
export function PetBody({ name, url, read, mind = null, look }: { name: string; url: string; read: () => HoundAt | null; mind?: HoundMind | null; look?: OwnLook }) {
  const root = useRef<THREE.Group>(null);
  const [model, setModel] = useState<CharacterModel | null>(() => characterModel(url));
  useEffect(() => {
    let on = true;
    loadCharacterModel(url).then((m) => { if (on && m) setModel(m); });
    return () => { on = false; };
  }, [url]);
  useFrame(() => {
    if (!root.current) return;
    const at = read();
    root.current.visible = !!at;
    if (!at) return;
    root.current.position.set(at.x, at.y, at.z);
    root.current.rotation.y = at.yaw;
  });
  return <group ref={root} name={name} scale={look?.size ?? 1}>{model && <model.Body gltf={model.gltf} motion={model.motion} entity={mind} look={look} />}</group>;
}
