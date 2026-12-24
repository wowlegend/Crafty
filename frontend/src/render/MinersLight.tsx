import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { playerPoint } from '../game/playerPoint.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';

/** Metres over the eye: a hand over the head. Any lower it is inside the hero, and lights everything but them. */
const OVER_EYE = 0.55;

/** The lamp the hero has with them where the sky's light does not reach: a lantern's orange, that goes with every step. */
export function MinersLight() {
  const anchor = useRef<Group>(null), request = useRef(makeLightRequest());
  useEffect(() => { request.current.color.set('#ffc188'); const off = registerPooledLight(request.current); return () => { off(); }; }, []);
  useFrame(({ clock, camera }) => {
    const r = request.current, at = anchor.current, p = playerPoint(camera.position), dark = inTheDark();
    r.anchor = at;
    r.intensity = dark < 0.02 ? 0 : dark * 7.5 * (1 + Math.sin(clock.elapsedTime * 7.3) * 0.02 + Math.sin(clock.elapsedTime * 3.1) * 0.03);
    r.distance = 17;
    r.decay = 1.7;
    at?.position.set(p.x, p.y + OVER_EYE, p.z);
  });
  return <group ref={anchor} />;
}
