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

/** What `hero` has on: `look` (game/armour.ts) once its suits are here, and until then what it had; and what is seen of the hero under it. `worn` is null while nothing is.
 *  A first suit's program takes a card seconds to make, and until its plates are in the picture nothing of the hero is left out: they stood there bald, with a hole for a chest. */
export function useArmour<H extends Wearer | null>(hero: H, look: string, own = false): { worn: Dressed | null; geometry: H extends null ? null : THREE.BufferGeometry } {
  const [up, setUp] = useState<Dressed | null>(null);
  const [now, setNow] = useState<{ on: Dressed; hero: Wearer } | null>(null);
  useEffect(() => {
    if (!hero || look === BARE) { setNow(null); return; }
    let on = true;
    dress(hero, look, own).then((d) => { if (on) setNow({ on: d, hero }); else d.dispose(); }, () => {});
    return () => { on = false; };
  }, [hero, look, own]);
  useEffect(() => {
    if (!now) return;
    now.hero.worn = now.on;
    now.on.covers = () => setUp(now.on);
    return () => { now.hero.worn = null; now.on.dispose(); };
  }, [now]);
  const worn = now && now.hero === hero ? now.on : null;
  return { worn, geometry: (worn && worn === up ? worn.geometry : hero?.geometry ?? null) as never };
}

/** The shield of the player's own hero, by name: it stays when their eyes are where one looks from. */
export const HELD = 'held-shield';
const IDENTITY = new THREE.Matrix4();
/** One that nobody looks at is in no picture, and covers all the same. */
const UNSEEN_MS = 4000;
type Plate = THREE.SkinnedMesh<THREE.BufferGeometry, Rimmed> & { awaited?: (() => void) | null };
/** `near`: whether it is near enough for its whole pictures (nearPictures.ts). */
export function ArmourWorn({ worn, hero, own = false, near }: { worn: Dressed; hero: Wearer; own?: boolean; near?: () => boolean }) {
  const all = useRef<THREE.Group>(null);
  useEffect(() => {
    const plates = [...all.current!.children] as Plate[], covers = () => worn.covers?.();
    let left = plates.length;
    for (const m of plates) m.awaited = () => { if (!--left) covers(); };
    const anyway = setTimeout(covers, UNSEEN_MS);
    return () => { clearTimeout(anyway); for (const m of plates) m.awaited = null; };
  }, [worn]);
  useFrame(() => {
    if (near?.() ?? true) for (const p of worn.plates) wantPictures(p.of);
    (all.current!.children as Plate[]).forEach((m, i) => {
      lightHero(m.material, own);
      m.material.userData.rim.uFlash.value = hero.flash;
      if (worn.plates[i]?.hair) m.material.color.copy(hero.hair).multiplyScalar(hero.light);
      else m.material.color.setScalar(hero.light);
    });
  });
  return (
    <group ref={all}>
      {worn.plates.map(({ geometry, skeleton, like, held, glow }) => (
        <skinnedMesh key={geometry.uuid} name={held ? HELD : undefined} geometry={geometry} skeleton={skeleton} castShadow receiveShadow frustumCulled={!own}
          onUpdate={(m) => m.bind(skeleton, IDENTITY)} onBeforeRender={() => drawAs(geometry, hero.far ? 'far' : 'near')} onBeforeShadow={() => drawAs(geometry, 'far')}>
          <MobRealMaterial own={own} like={like} vertexColors={!!geometry.getAttribute('color')} emissiveIntensity={glow} />
        </skinnedMesh>
      ))}
    </group>
  );
}
