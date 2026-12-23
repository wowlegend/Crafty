// The realistic body's material: a physically lit surface with the maps scripts/art/sculpt/bake.py made, plus the two things
// a fight writes on every body, the edge light and the contact flash (characterStyle.ts installRim). One for each body, so
// each flashes on its own; the maps and the program are shared.
import { MeshStandardMaterial, type ColorRepresentation } from 'three';
import { extend, type ThreeElements } from '@react-three/fiber';
import { installRim, REAL_RIM } from './characterStyle.ts';
import { useWebGPUCanvas } from './webgpuCanvas.js';
import { skyLight } from './skyLight.js';

class MobRealMaterialImpl extends MeshStandardMaterial {
  constructor() {
    super();
    installRim(this, REAL_RIM);
    this.customProgramCacheKey = () => 'mobRealRim';
  }
}
// The node twin for the WebGPU canvas comes from render/webgpuRenderer.js, as MobToonMaterial's does.
extend({ MobRealMaterialImpl, MobRealTwinMaterialImpl: MobRealMaterialImpl });
export function setMobRealMaterialClass(Impl: new () => object) {
  extend({ MobRealTwinMaterialImpl: Impl });
}

/** `like`: the glTF's own material, whose maps this one wears; `emissive` lights only what its glow map paints. */
export function MobRealMaterial({ like, emissive = '#ffffff', emissiveIntensity = 1, ...props }: ThreeElements['meshStandardMaterial'] & { like: MeshStandardMaterial; emissive?: ColorRepresentation }) {
  // Its own element, registered above, which takes what a standard material does.
  const Material = (useWebGPUCanvas() ? 'mobRealTwinMaterialImpl' : 'mobRealMaterialImpl') as string as 'meshStandardMaterial';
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
