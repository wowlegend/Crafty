import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, Vector3, type Group } from 'three';
import { playerPoint } from '../game/playerPoint.ts';
import { ownChild } from '../game/heroes.ts';
import { useOwnLook, WARM_FIRE } from '../game/looks.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { inFire } from './fireColour.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { lanternLit, ownLantern } from './lantern.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';

/** Metres over the eye: a hand over the head. Any lower it is inside the hero, and lights everything but them. */
const OVER_EYE = 0.55;

const WHITE = new Color('#ffffff');

const NIGHT = 2.6, DEEP = 7.5, AHEAD = 1.05;
const _ahead = new Vector3();

/** The lamp the hero has with them where the sky's light does not reach: a lantern's orange, that goes with every step. */
export function MinersLight() {
  const anchor = useRef<Group>(null), request = useRef(makeLightRequest());
  const fire = useOwnLook((s) => s.look.fire);
  // A lantern throws a paler light than its flame.
  useEffect(() => { inFire(fire, WARM_FIRE, request.current.color).lerp(WHITE, 0.2); }, [fire]);
  useEffect(() => { const off = registerPooledLight(request.current); return () => { off(); }; }, []);
  useFrame(({ clock, camera }) => {
    const r = request.current, at = anchor.current, p = playerPoint(camera.position), dark = inTheDark();
    // Out of doors by night it is the lantern itself that lights the grass about their knees, where the machine has a light to spare.
    const { litAs, qualityTier } = useGameStore.getState();
    const night = ownLantern.carried && (litAs ?? qualityTier) !== 'low' ? lanternLit() * NIGHT : 0, out = night > dark * DEEP; // whichever is the brighter: no dark step at a cave's mouth
    r.anchor = at;
    r.intensity = (out ? night : dark < 0.02 ? 0 : dark * DEEP) * (1 + Math.sin(clock.elapsedTime * 7.3) * 0.02 + Math.sin(clock.elapsedTime * 3.1) * 0.03);
    r.distance = out ? (ownChild() ? 11 : 6.5) : 17; // a child carries light and little else
    r.decay = 1.7;
    r.lightsHands = !out;
    // Thrown ahead, or it would stand in the hero and burn their back white.
    const d = out ? camera.getWorldDirection(_ahead) : _ahead.set(0, 0, 0), far = Math.hypot(d.x, d.z) || 1;
    at?.position.set(p.x + d.x / far * AHEAD, p.y + (out ? -0.85 : OVER_EYE), p.z + d.z / far * AHEAD);
  });
  return <group ref={anchor} />;
}
