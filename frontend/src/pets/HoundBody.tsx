// A storm hound in the world: the pup at each of its three ages, and its mother. Each has a body of its own
// (scripts/art/sculpt/cast/_storm.py), drawn and moved as every sculpted body is (render/CharacterBody.tsx).
import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { lightOf, swellOf, type Change } from '../game/growing.ts';
import { tossHeight } from '../game/mobSlide.ts';
import { realDelta, worldNow } from '../game/worldClock.ts';
import { faceView } from '../game/faceView.ts';
import { wearLight } from '../render/feedbackGrammar.ts';
import { dancesAlong } from '../render/dancesAlong.ts';
import type { OwnLook } from '../render/ownLook.ts';
import { characterModel, loadCharacterModel, STORM_MODEL_URLS, type CharacterModel } from '../render/characterModels.js';

const UP = new THREE.Vector3(0, 1, 0);
export type HoundKind = keyof typeof STORM_MODEL_URLS;
/** Where a hound stands this frame: its feet and its heading, and the turn of what it stands on, where that has one. How fast it goes the body sees for itself. */
export interface HoundAt { x: number; y: number; z: number; yaw: number; on?: THREE.Quaternion | null }
/** The stamps its clips read, on the world's clock: a bite, a pat, a howl; and a move that goes on where it stands (a hen's pecking), since when. */
export interface HoundMind { lastAttackTime?: number; happyUntil?: number; howlUntil?: number; /** It is becoming its next age (game/growing.ts). */ change?: Change | null; toss?: { at: number; h: number; ms: number }; plays?: string | null; playsFrom?: number; /** Its own pace, where what it stands on moves too. */ pace?: number | null; /** It is at its player's heels, and lies down where they stay (game/wildLife.ts). */ follows?: boolean }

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
  const shone = useRef(false);
  const along = useRef({ up: 0, lean: 0, turn: 0, w: 0 });
  useFrame((_, delta) => {
    if (!root.current) return;
    const at = read();
    root.current.visible = !!at && !faceView.on; // the bag's window is on the hero
    if (!at) return;
    root.current.position.set(at.x, at.y, at.z);
    root.current.quaternion.setFromAxisAngle(UP, at.yaw);
    const change = mind?.change;
    if (change || shone.current) {
      const now = worldNow(), light = change ? lightOf(change, now) : 0, own = look?.size ?? 1;
      root.current.position.y += tossHeight(mind!, now);
      root.current.scale.setScalar(change ? own * swellOf(change, now) : own);
      root.current.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m?.userData) wearLight(m, change?.colour ?? '#ffffff', light); });
      shone.current = !!change;
    }
    if (at.on) root.current.quaternion.premultiply(at.on);
    // One without a mind of its own has a rider.
    if (mind && !mind.plays) dancesAlong(root.current, along.current, at, realDelta(delta));
  });
  return <group ref={root} name={name} scale={look?.size ?? 1}>{model && <model.Body gltf={model.gltf} motion={model.motion} entity={mind} look={look} />}</group>;
}
