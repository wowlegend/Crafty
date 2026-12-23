// R3F wrapper: a per-instance MeshToonMaterial with the shared 2-band gradient
// + the fresnel rim baked in at construction (so onBeforeCompile is set before
// first compile). `rimStrength` defaults to RIM.strength at every tier; a caller may
// set its own (0 disables the rim cheaply without a recompile). Isolated from the pure
// characterStyle.ts so the unit test stays renderer-free.
import { MeshToonMaterial, type ColorRepresentation } from 'three';
import { extend, type ThreeElements } from '@react-three/fiber';
import { getToonGradient, installRim, RIM, type RimUniforms } from './characterStyle.ts';
import { useWebGPUCanvas } from './webgpuCanvas.js';
import { skyFrameRef } from './mood.js';

class MobToonMaterialImpl extends MeshToonMaterial {
  constructor() {
    super();
    this.gradientMap = getToonGradient();
    installRim(this); // strength overridable per-instance via userData.rim
  }
}
// WebGPURenderer does not run onBeforeCompile, so the rim and the flash would be lost: render/webgpuRenderer.js
// registers the node twin (render/mobToonNodeMaterial.ts) as the WebGPU canvas's element before the scene mounts.
extend({ MobToonMaterialImpl, MobToonTwinMaterialImpl: MobToonMaterialImpl });
let twin: new () => object = MobToonMaterialImpl;
export function setMobToonMaterialClass(Impl: typeof twin) {
  twin = Impl;
  extend({ MobToonTwinMaterialImpl: Impl });
}
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const mobToonMaterialClass = () => twin;

export function MobToonMaterial({ color, rimStrength = RIM.strength, rimColor, moonlit = false, ...props }: ThreeElements['meshToonMaterial'] & { rimStrength?: number; rimColor?: ColorRepresentation; moonlit?: boolean }) {
  // Its own element, registered above, which takes what a toon material does.
  const Material = (useWebGPUCanvas() ? 'mobToonTwinMaterialImpl' : 'mobToonMaterialImpl') as string as 'meshToonMaterial';
  return (
    <Material
      attach="material"
      color={color}
      onUpdate={(self) => {
        const rim: RimUniforms | undefined = self.userData.rim;
        if (rim) {
          rim.uRimStrength.value = rimStrength;
          // S2-B1-M7b: optional per-instance rim color (the beast wants an ELEMENT-colored edge glow on a
          // DARK ink body; mobs omit it and keep the default blue-white rim). uRimColor is per-instance.
          if (rimColor) rim.uRimColor.value.set(rimColor);
          // `moonlit`: the sky's own rim colour, live, for what stands in the world and says nothing with its edge.
          else if (moonlit) rim.uRimColor.value = skyFrameRef.current.rim;
        }
      }}
      {...props}
    />
  );
}
