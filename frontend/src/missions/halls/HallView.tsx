// HallView.tsx — one of the missions' halls, or a carved thing in it, once its mason (makers.ts) has made it. Until then the blocks it is
// laid over are what is seen.
import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { Baked } from './bake.ts';
import { hallLooks, looksHere, type Water } from './look.ts';
import type { HallName } from './makers.ts';
import type { Stuff } from './mason.ts';
import { workOf } from './quarry.ts';

function geometry(b: Baked) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(b.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(b.normal, 3, true));
  g.setAttribute('tone', new THREE.BufferAttribute(b.color, 3, true));
  g.setAttribute('lit', new THREE.BufferAttribute(b.lit, 4, true));
  g.setIndex(new THREE.BufferAttribute(b.index, 1));
  return g;
}
type Parts = [Stuff, THREE.BufferGeometry, THREE.Material][];
/** `casts`: what stands under the open sky throws a shadow; what lies on blocks leaves that to them. */
export function HallView({ name, water, casts = false }: { name: HallName; water: Water; casts?: boolean }) {
  const [parts, setParts] = useState<Parts | null>(null);
  useEffect(() => {
    let on = true, mine: Parts = [];
    void Promise.all([workOf(name), looksHere()]).then(([hall]) => {
      if (!on) return;
      const looks = hallLooks(water);
      mine = (Object.entries(hall) as [Stuff, Baked][]).map(([stuff, b]) => [stuff, geometry(b), looks[stuff]]);
      setParts(mine);
    });
    return () => { on = false; for (const [, g] of mine) g.dispose(); };
  }, [name, water]);
  return parts && <group>{parts.map(([stuff, g, m]) => <mesh key={stuff} name={`hall-${stuff}`} geometry={g} material={m} castShadow={casts && stuff !== 'shaft'} receiveShadow={stuff !== 'shaft'} renderOrder={stuff === 'shaft' ? 6 : 0} />)}</group>;
}
