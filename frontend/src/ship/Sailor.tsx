// Sailor.tsx: the player's own body at the wheel, for the view from behind the ship. It is the traveller their friends see
// (render/heroBody.tsx), in the cloth they fight in.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { lanternLit } from '../render/lantern.ts';
import { BONES, HeroBody, HIP_M, makeHero, stepLoose, useHero } from '../render/heroBody.tsx';
import { worldDelta, worldNow } from '../game/worldClock.js';
import { armourLook, inHat } from '../game/armour.ts';
import { HEROES, useOwnHero } from '../game/heroes.ts';
import { useOwnLook } from '../game/looks.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { DECK, HELM } from './shipShape.js';
import { headway } from './sail.ts';
import { seenFromOutside, shipHull } from './ship.ts';

export default function Sailor() {
  const own = useOwnHero((s) => s.hero), gltf = useHero(own), hat = useOwnLook((s) => s.look.hat), armour = useGameStore((s) => inHat(armourLook(s.equipment), hat));
  const hero = useMemo(() => (gltf ? makeHero(gltf, HEROES[own].cloth) : null), [gltf, own]);
  useEffect(() => () => hero?.dispose(), [hero]);
  const dyes = useOwnLook((s) => s.look);
  useLayoutEffect(() => hero?.paint(dyes, HEROES[own].cloth), [hero, dyes, own]);
  const root = useRef<THREE.Group>(null);
  const pose = useMemo(() => new Float32Array(Object.keys(BONES).length * 3), []);
  useFrame((_, delta) => {
    const g = root.current;
    if (!g) return;
    g.visible = seenFromOutside();
    if (!g.visible || !hero) return;
    const h = shipHull(), t = worldNow() / 1000, lean = h.spin * 0.5, v = Math.min(1, Math.abs(headway(h)) / 20), sway = Math.sin(t * 1.3) * 0.03;
    const wheel = h.rudder;
    const put = (b: keyof typeof BONES, x: number, y: number, z: number) => { const i = BONES[b] * 3; pose[i] = x; pose[i + 1] = y; pose[i + 2] = z; };
    put('hips', 0.04, 0, -lean * 0.4 - h.roll * 0.6);
    put('spine', 0.12 + v * 0.1 - h.pitch * 0.6, -wheel * 0.2, -lean * 0.4 + sway);
    put('head', -0.1, wheel * 0.35, lean * 0.3);
    // Hands on the rim: they climb and drop as the wheel goes over.
    put('armL', -1.35 - wheel * 0.38, 0.12, 0.1); put('foreL', -0.35 - Math.abs(wheel) * 0.25, 0, 0);
    put('armR', -1.35 + wheel * 0.38, -0.12, -0.1); put('foreR', -0.35 - Math.abs(wheel) * 0.25, 0, 0);
    put('handR', 0.4, 0, 0);
    put('legL', -0.14, 0, 0.16); put('shinL', 0.2, 0, 0); put('legR', 0.1, 0, -0.16); put('shinR', 0.12, 0, 0);
    put('cape', 0.25 + v * 0.75, 0, 0); put('hem', 0.2 + v * 0.4 + 0.12 * Math.sin(t * 9 - 1) * v, 0, 0);
    hero.pose(pose, 0, HIP_M - 0.03, 0, 0);
    hero.handsFull = true;
    hero.lantern!.glow(worldDelta(delta), lanternLit());
    stepLoose(hero, worldDelta(delta));
  });
  return (
    <group ref={root} position={[HELM.x, DECK.quarter, HELM.z - 0.15]} rotation={[0, Math.PI, 0]} visible={false}>
      {hero && <HeroBody hero={hero} armour={armour} />}
    </group>
  );
}
