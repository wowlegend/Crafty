// The realistic body's material: a physically lit surface with the maps scripts/art/sculpt/bake.py made, plus the two things
// a fight writes on every body, the edge light and the contact flash (render/mobNodeMaterials.ts). One for each body, so
// each flashes on its own; the maps and the program are shared.
import type { ColorRepresentation, MeshStandardMaterial } from 'three';
import { extend, type ThreeElements } from '@react-three/fiber';
import { BodyGlowNodeMaterial, GreatBodyNodeMaterial, GreatGlowNodeMaterial, MobRealNodeMaterial, OwnBodyNodeMaterial } from './mobNodeMaterials.ts';

extend({ MobRealNodeMaterial, GreatBodyNodeMaterial, GreatGlowNodeMaterial, OwnBodyNodeMaterial, BodyGlowNodeMaterial });
// Each takes what three's own material of its kind does.
const GreatGlow = 'greatGlowNodeMaterial' as string as 'meshBasicMaterial', BodyGlow = 'bodyGlowNodeMaterial' as string as 'meshBasicMaterial';
const GreatBody = 'greatBodyNodeMaterial' as string as 'meshStandardMaterial', OwnBody = 'ownBodyNodeMaterial' as string as 'meshStandardMaterial';
const Real = 'mobRealNodeMaterial' as string as 'meshStandardMaterial';

/** What glows by itself on a body of a common size. */
export function BodyGlowMaterial(props: ThreeElements['meshBasicMaterial']) {
  return <BodyGlow attach="material" {...props} />;
}
/** What glows by itself on a great body. */
export function GreatGlowMaterial(props: ThreeElements['meshBasicMaterial']) {
  return <GreatGlow attach="material" {...props} />;
}

/** `like`: the glTF's own material, whose maps this one wears; `great`: it opens wide round a hero it hides; `own`: it is the hero's; `emissive` lights only what its glow map paints. */
export function MobRealMaterial({ like, great = false, own = false, emissive = '#ffffff', emissiveIntensity = 1, ...props }: ThreeElements['meshStandardMaterial'] & { like: MeshStandardMaterial; great?: boolean; own?: boolean; emissive?: ColorRepresentation }) {
  const Material = great ? GreatBody : own ? OwnBody : Real;
  return (
    <Material
      attach="material"
      map={like.map}
      normalMap={like.normalMap}
      normalScale={like.normalScale}
      aoMap={like.aoMap}
      aoMapIntensity={0.65}
      roughnessMap={like.roughnessMap}
      metalnessMap={like.metalnessMap}
      emissiveMap={like.emissiveMap}
      emissive={like.emissiveMap ? emissive : '#000000'}
      emissiveIntensity={emissiveIntensity}
      roughness={1}
      metalness={1}
      alphaTest={like.alphaTest}
      side={like.side}
      {...props}
    />
  );
}
