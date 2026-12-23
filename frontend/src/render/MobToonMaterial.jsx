// R3F wrapper: a per-instance MeshToonMaterial with the shared 2-band gradient
// + the fresnel rim baked in at construction (so onBeforeCompile is set before
// first compile). `rimStrength` defaults to RIM.strength at every tier; a caller may
// set its own (0 disables the rim cheaply without a recompile). Kept in a .jsx file + isolated from the pure
// characterStyle.js so the unit test stays renderer-free.
import { MeshToonMaterial } from 'three';
import { extend } from '@react-three/fiber';
import { getToonGradient, installRim, RIM } from './characterStyle';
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
// registers the node twin (render/mobToonNodeMaterial.js) as the WebGPU canvas's element before the scene mounts.
extend({ MobToonMaterialImpl, MobToonTwinMaterialImpl: MobToonMaterialImpl });
let twin = MobToonMaterialImpl;
export function setMobToonMaterialClass(Impl) {
  twin = Impl;
  extend({ MobToonTwinMaterialImpl: Impl });
}
/** @internal No game code calls it; only its tests do, to see what render/webgpuRenderer.js installed. */
export const mobToonMaterialClass = () => twin;

/** @param {{ color?: import('three').ColorRepresentation, rimStrength?: number, rimColor?: import('three').ColorRepresentation, moonlit?: boolean, [prop: string]: any }} props */
export function MobToonMaterial({ color, rimStrength = RIM.strength, rimColor, moonlit = false, ...props }) {
  const Material = useWebGPUCanvas() ? 'mobToonTwinMaterialImpl' : 'mobToonMaterialImpl';
  return (
    <Material
      attach="material"
      color={color}
      onUpdate={(self) => {
        if (self.userData.rim) {
          self.userData.rim.uRimStrength.value = rimStrength;
          // S2-B1-M7b: optional per-instance rim color (the beast wants an ELEMENT-colored edge glow on a
          // DARK ink body; mobs omit it and keep the default blue-white rim). uRimColor is per-instance.
          if (rimColor) self.userData.rim.uRimColor.value.set(rimColor);
          // `moonlit`: the sky's own rim colour, live, for what stands in the world and says nothing with its edge.
          else if (moonlit) self.userData.rim.uRimColor.value = skyFrameRef.current.rim;
        }
      }}
      {...props}
    />
  );
}
