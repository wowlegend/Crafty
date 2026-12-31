// ArmourWorn.tsx: the plates of what a hero wears (armour.ts), drawn on the hero's own bones.
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BARE } from '../game/armour.ts';
import { dress, type Dressed, type Wearer } from './armour.ts';
import { drawAs } from './characterInstance.ts';
import { lightHero, type Rimmed } from './heroLight.ts';
import { wantPictures } from './nearPictures.ts';
import { MobRealMaterial } from './MobRealMaterial.tsx';

/** What `hero` has on: `look` (game/armour.ts) once its suits are here, and until then what it had. Null while nothing is worn. */
export function useArmour(hero: Wearer | null, look: string): Dressed | null {
  const [now, setNow] = useState<{ on: Dressed; hero: Wearer } | null>(null);
  useEffect(() => {
    if (!hero || look === BARE) { setNow(null); return; }
    let on = true;
    dress(hero, look).then((d) => { if (on) setNow({ on: d, hero }); else d.dispose(); }, () => {});
    return () => { on = false; };
  }, [hero, look]);
  useEffect(() => {
    if (!now) return;
    now.hero.worn = now.on;
    return () => { now.hero.worn = null; now.on.dispose(); };
  }, [now]);
  return now && now.hero === hero ? now.on : null;
}

const IDENTITY = new THREE.Matrix4();
/** `near`: whether it is near enough for its whole pictures (nearPictures.ts). */
export function ArmourWorn({ worn, hero, own = false, near }: { worn: Dressed; hero: Wearer; own?: boolean; near?: () => boolean }) {
  const all = useRef<THREE.Group>(null);
  useFrame(() => {
    if (near?.() ?? true) for (const p of worn.plates) wantPictures(p.of);
    for (const m of all.current!.children as THREE.SkinnedMesh<THREE.BufferGeometry, Rimmed>[]) {
      lightHero(m.material);
      m.material.userData.rim.uFlash.value = hero.flash;
      m.material.color.setScalar(hero.light);
    }
  });
  return (
    <group ref={all}>
      {worn.plates.map(({ geometry, skeleton, like }) => (
        <skinnedMesh key={geometry.uuid} geometry={geometry} skeleton={skeleton} castShadow receiveShadow frustumCulled={!own}
          onUpdate={(m) => m.bind(skeleton, IDENTITY)} onBeforeRender={() => drawAs(geometry, hero.far ? 'far' : 'near')} onBeforeShadow={() => drawAs(geometry, 'far')}>
          <MobRealMaterial own={own} like={like} />
        </skinnedMesh>
      ))}
    </group>
  );
}
