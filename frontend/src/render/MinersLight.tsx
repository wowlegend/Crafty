import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';

/** The lamp the hero has with them where the sky's light does not reach: a lantern's orange, by their shoulder. */
export function MinersLight() {
  const anchor = useRef<Group>(null), request = useRef(makeLightRequest());
  useEffect(() => { request.current.color.set('#ffc188'); const off = registerPooledLight(request.current); return () => { off(); }; }, []);
  useFrame(({ clock }) => {
    const r = request.current, at = anchor.current, p = useGameStore.getState().playerPosition, dark = inTheDark();
    r.anchor = at;
    r.intensity = dark < 0.02 || !p ? 0 : dark * 7.5 * (1 + Math.sin(clock.elapsedTime * 7.3) * 0.02 + Math.sin(clock.elapsedTime * 3.1) * 0.03);
    r.distance = 17;
    r.decay = 1.7;
    if (at && p) at.position.set(p.x, p.y + 1.35, p.z);
  });
  return <group ref={anchor} />;
}
