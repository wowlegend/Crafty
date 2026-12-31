// FriendKite.tsx: the Ember Kite over somebody who is seen to fly, a friend (net/ui/Friends.tsx) or the hero from behind (fight/FightHero.tsx), inside the
// group that stands at their feet and faces +Z the way they look.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldNow } from '../game/worldClock.ts';
import { kiteGeometry, makeKiteLook, WING_BACK_M } from './kite.ts';

/** The middle of their fists is this high over their soles while they hang (motion/life.ts), metres; and the wing this much higher over them than over an eye. */
const HANDS_M = 2.2, OVER_M = 0.55;

/** `m` is their motion, rewritten each frame: `glide` 0 to 1, m/s along the ground and up. `over` is the eye's height over the feet, metres; `cloth`: their own colour. */
export function FriendKite({ m, over, cloth }: { m: Readonly<{ glide: number; speed: number; vy: number }>; over: number; cloth?: string }) {
  const root = useRef<THREE.Group>(null);
  const geometry = useMemo(() => kiteGeometry(HANDS_M - over - OVER_M), [over]), look = useMemo(() => makeKiteLook(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => look.dispose(), [look]);
  useEffect(() => { if (cloth) look.dye(cloth); }, [look, cloth]);
  useFrame(() => {
    const g = root.current;
    if (!g) return;
    g.visible = m.glide > 0.02;
    if (!g.visible) return;
    const time = worldNow() / 1000;
    g.scale.set(m.glide, m.glide, 0.3 + 0.7 * m.glide);
    g.rotation.set(-m.vy * 0.02, Math.PI, Math.sin(time * 1.9) * 0.04);
    look.step(time, 0.5 + m.speed / 26);
  });
  return (
    <group ref={root} position={[0, over, 0]} visible={false}>
      <mesh geometry={geometry} material={look.material} position={[0, OVER_M, WING_BACK_M]} castShadow receiveShadow frustumCulled={false} />
    </group>
  );
}
