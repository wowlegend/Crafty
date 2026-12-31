// HotSprings.tsx: what moves about the nearest warm spring: the water in its pools, the steam, and what its vent throws up, which is seen from far over
// the land. Its stone is a landmark's (LandmarkModels.tsx), what it does to a player missions/secrets/hotspring.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createFallsBed } from '../audio/fallsBed.ts';
import { sharedSeconds } from '../net/sharedClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { VENT } from '../world/hotspring.ts';
import { ERUPTS, roundOf } from '../world/hotspringClock.ts';
import { column, eruption, plume, springPlace, springWater, steam } from './hotspringLook.ts';
import { springHere, springShapes } from './hotspringShape.ts';

/** How near each is drawn, metres. */
const WATER_M = 170, STEAM_M = 240, DROPS_M = 320, JET_SEEN_M = 1900;
const STEAM = { low: 26, med: 44, high: 70 } as const, DROPS = { low: 160, med: 320, high: 520 } as const;

function make(shape: THREE.BufferGeometry) {
  const place = springPlace(), water = new THREE.Mesh(shape, springWater()), mist = steam(place, STEAM.high), drops = eruption(place, DROPS.high, true), cloud = eruption(place, 40, false), jet = column(place), over = plume(place);
  water.name = 'spring-water'; mist.name = 'spring-steam'; drops.name = 'spring-drops'; cloud.name = 'spring-cloud'; jet.name = 'spring-jet'; over.name = 'spring-plume';
  for (const m of [mist, drops, cloud, jet, over]) m.frustumCulled = false;
  jet.renderOrder = 3; drops.renderOrder = 4; mist.renderOrder = cloud.renderOrder = over.renderOrder = 4;
  return { place, water, mist, drops, cloud, jet, over, all: [water, mist, over, cloud, jet, drops] };
}

export function HotSprings() {
  const [near, setNear] = useState(false), group = useRef<THREE.Group>(null), kit = useRef<ReturnType<typeof make> | null>(null), bed = useMemo(() => createFallsBed(), []), heard = useRef(0);
  useEffect(() => {
    if (!near) return;
    let live = true;
    void springShapes().then(({ water }) => {
      if (!live || !group.current) return;
      kit.current = make(water);
      group.current.add(...kit.current.all);
    });
    return () => {
      live = false;
      if (kit.current) for (const m of kit.current.all) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      kit.current = null;
      bed.stop();
    };
  }, [near, bed]);
  useFrame(({ camera }) => {
    const s = springHere.at;
    if (!!s !== near) setNear(!!s);
    const k = kit.current;
    if (!s || !k) return;
    const c = Math.cos(s.yaw), q = Math.sin(s.yaw), into = springHere.into ?? roundOf(sharedSeconds(), s.x, s.z), d = Math.hypot(camera.position.x - s.x, camera.position.z - s.z);
    k.place.at.value.set(s.x, s.y, s.z); k.place.turn.value.set(c, q); k.place.into.value = into;
    k.water.position.set(s.x, s.y, s.z); k.water.rotation.y = s.yaw;
    const tier = useGameStore.getState().qualityTier as keyof typeof STEAM;
    (k.mist.geometry as THREE.InstancedBufferGeometry).instanceCount = STEAM[tier] ?? STEAM.med;
    (k.drops.geometry as THREE.InstancedBufferGeometry).instanceCount = DROPS[tier] ?? DROPS.med;
    k.water.visible = d < WATER_M;
    k.mist.visible = d < STEAM_M;
    k.over.visible = d < JET_SEEN_M;
    k.drops.visible = d < DROPS_M && into < ERUPTS.for + 3;
    k.jet.visible = d < JET_SEEN_M && into < ERUPTS.for + 1.6;
    k.cloud.visible = d < JET_SEEN_M && into < ERUPTS.for + 12;
    const now = performance.now();
    if (now - heard.current < 200) return;
    heard.current = now;
    const x = s.x + VENT.z * q - camera.position.x, z = s.z + VENT.z * c - camera.position.z, away = Math.hypot(x, z), e = camera.matrixWorld.elements;
    bed.hear(into < ERUPTS.for ? away + 8 : Infinity, (x * e[0]! + z * e[2]!) / Math.max(1, away));
  });
  return <group ref={group} name="hot-springs" />;
}
