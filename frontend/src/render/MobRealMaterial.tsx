// The realistic body's material: a physically lit surface with the maps scripts/art/sculpt/bake.py made, plus the two things
// a fight writes on every body, the edge light and the contact flash (characterStyle.ts installRim). One for each body, so
// each flashes on its own; the maps and the program are shared.
import { MeshBasicMaterial, MeshStandardMaterial, type ColorRepresentation } from 'three';
import { extend, type ThreeElements } from '@react-three/fiber';
import { installRim, REAL_RIM } from './characterStyle.ts';
import { useWebGPUCanvas } from './webgpuCanvas.js';
import { skyLight } from './skyLight.js';
import { seeThrough } from './seeThrough.ts';

class MobRealMaterialImpl extends MeshStandardMaterial {
  constructor() {
    super();
    installRim(this, REAL_RIM);
    this.customProgramCacheKey = () => 'mobRealRim';
  }
}
/** The same on a body great enough to stand over a hero, and what glows on it (render/seeThrough.ts). */
class GreatBodyMaterialImpl extends MobRealMaterialImpl { constructor() { super(); seeThrough(this); } }
class GreatGlowMaterialImpl extends MeshBasicMaterial { constructor() { super(); seeThrough(this); } }
// The node twins for the WebGPU canvas comes from render/webgpuRenderer.js, as MobToonMaterial's does.
extend({ MobRealMaterialImpl, GreatBodyMaterialImpl, GreatGlowMaterialImpl, MobRealTwinMaterialImpl: MobRealMaterialImpl, GreatBodyTwinMaterialImpl: GreatBodyMaterialImpl, GreatGlowTwinMaterialImpl: GreatGlowMaterialImpl });
type Class = new () => object;
export function setMobRealMaterialClass(body: Class, great: Class, glow: Class) {
  extend({ MobRealTwinMaterialImpl: body, GreatBodyTwinMaterialImpl: great, GreatGlowTwinMaterialImpl: glow });
}

/** What glows by itself on a great body. */
export function GreatGlowMaterial(props: ThreeElements['meshBasicMaterial']) {
  const Material = (useWebGPUCanvas() ? 'greatGlowTwinMaterialImpl' : 'greatGlowMaterialImpl') as string as 'meshBasicMaterial';
  return <Material attach="material" {...props} />;
}

/** `like`: the glTF's own material, whose maps this one wears; `great`: it opens round a hero it hides; `emissive` lights only what its glow map paints. */
export function MobRealMaterial({ like, great = false, emissive = '#ffffff', emissiveIntensity = 1, ...props }: ThreeElements['meshStandardMaterial'] & { like: MeshStandardMaterial; great?: boolean; emissive?: ColorRepresentation }) {
  // Its own element, registered above, which takes what a standard material does.
  const Material = `${great ? 'greatBody' : 'mobReal'}${useWebGPUCanvas() ? 'Twin' : ''}MaterialImpl` as string as 'meshStandardMaterial';
  return (
    <Material
      attach="material"
      map={like.map}
      normalMap={like.normalMap}
      normalScale={like.normalScale}
      aoMap={like.aoMap}
      roughnessMap={like.roughnessMap}
      metalnessMap={like.metalnessMap}
      emissiveMap={like.emissiveMap}
      emissive={like.emissiveMap ? emissive : '#000000'}
      emissiveIntensity={emissiveIntensity}
      roughness={1}
      metalness={1}
      envMap={skyLight()}
      alphaTest={like.alphaTest}
      side={like.side}
      {...props}
    />
  );
}
