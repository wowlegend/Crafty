// HallView.tsx — one of the missions' halls, or a carved thing in it, once its mason (makers.ts) has made it. Until then the blocks it is
// laid over are what is seen.
import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { Baked } from './bake.ts';
import { hallLooks, type Water } from './look.ts';
import type { HallName } from './makers.ts';
import type { Stuff } from './mason.ts';
import { hallOf } from './quarry.ts';

function geometry(b: Baked) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3, true));
  g.setAttribute('tone', new THREE.BufferAttribute(b.color, 3, true));
  g.setAttribute('lit', new THREE.BufferAttribute(b.lit, 3, true));
  g.setIndex(new THREE.BufferAttribute(b.index, 1));
  return g;
}
type Parts = [Stuff, THREE.BufferGeometry, THREE.Material][];
export function HallView({ name, water }: { name: HallName; water: Water }) {
  const [parts, setParts] = useState<Parts | null>(null);
  useEffect(() => {
    let on = true, mine: Parts = [];
    void Promise.all([hallOf(name), hallLooks(water)]).then(([hall, looks]) => {
      if (!on) return;
      mine = (Object.entries(hall) as [Stuff, Baked][]).map(([stuff, b]) => [stuff, geometry(b), looks[stuff]]);
      setParts(mine);
    });
    return () => { on = false; for (const [, g] of mine) g.dispose(); };
  }, [name, water]);
  return parts && <group>{parts.map(([stuff, g, m]) => <mesh key={stuff} name={`hall-${stuff}`} geometry={g} material={m} castShadow={stuff === 'wall' || stuff === 'carved' || stuff === 'bronze'} receiveShadow={stuff !== 'shaft'} renderOrder={stuff === 'shaft' ? 6 : 0} />)}</group>;
}
