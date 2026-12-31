// PupName.tsx: the name a player gave their pup, over its head while they look at it, and for as long as it is glad of a stroke. It is at their
// heels all day, so it says its name to whoever turns to it and not over every fight.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getStance } from '../game/combatStance.ts';
import { realDelta, worldNow } from '../game/worldClock.ts';
import { faceView } from '../game/faceView.ts';
import { CanvasTextComponent as Text, type CanvasText } from '../render/canvasText.tsx';
import { pictureAsked } from '../render/snapshot.ts';
import { titleViewOn } from '../render/titleView.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { HoundAt } from './HoundBody.tsx';
import type { Stage } from './pup.ts';

/** How far over its feet, by its age, and how far off it is read, metres; and how near the middle of the view it is looked at, a cosine. */
const OVER_M: Readonly<Record<Stage, number>> = { 1: 0.95, 2: 1.35, 3: 3.05 }, READ_M = 11, LOOKED_AT = 0.955;
/** From here on it is as big as it is in the world, as the other names are (render/Nametags.tsx). */
const FULL_M = 6;
const _to = new THREE.Vector3(), _way = new THREE.Vector3();

export function PupName({ read, pup }: { read: () => HoundAt | null; pup: { readonly stage: Stage; readonly happyUntil: number } }) {
  const group = useRef<THREE.Group>(null), text = useRef<CanvasText>(null), shown = useRef(0);
  useFrame(({ camera }, delta) => {
    const dt = realDelta(delta), g = group.current, words = text.current, s = useGameStore.getState(), name = s.pup?.name, at = name ? read() : null;
    if (!g || !words) return;
    if (!name || !at || titleViewOn() || s.missionShot || pictureAsked() || faceView.on) { g.visible = false; shown.current = 0; return; }
    const top = at.y + OVER_M[pup.stage];
    _to.set(at.x, top - 0.4, at.z).sub(_way.setFromMatrixPosition(camera.matrixWorld));
    const far = _to.length(), looked = _to.dot(camera.getWorldDirection(_way)) > far * LOOKED_AT;
    const wanted = far < READ_M && !getStance().engaged && (looked || pup.happyUntil > worldNow());
    shown.current = THREE.MathUtils.clamp(shown.current + (wanted ? dt * 5 : -dt * 2.5), 0, 1);
    g.visible = shown.current > 0.01;
    if (!g.visible) return;
    g.position.set(at.x, top, at.z);
    camera.getWorldQuaternion(g.quaternion);
    g.scale.setScalar(Math.max(0.2, Math.min(1, far / FULL_M)) * (0.7 + 0.3 * shown.current));
    if (words.text !== name) { words.text = name; words.sync(); }
  });
  return (
    <group ref={group} visible={false} name="pup-name">
      <Text ref={text} fontSize={0.3} anchorX="center" anchorY="bottom" outlineWidth={0.026} outlineColor="#0B141C" color="#3DFFB0" />
    </group>
  );
}
