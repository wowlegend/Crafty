import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn, uniform, varying, vec2, vec3, vec4, float, cos, sin, inversesqrt, min, max, pow, dot, mix, clamp, smoothstep,
  normalize, reflect, positionGeometry, normalLocal, normalView, positionViewDirection, cameraViewMatrix,
  materialColor, materialEmissive, attribute,
} from 'three/tsl';
import * as THREE from 'three';
import { WAVES, STEEPNESS, CELL_KEEP, CELL_LOSE } from '../world/oceanProfile.js';
import { CALM_WAVES } from '../world/seaFace.ts';
import {
  OCEAN_SURFACE, FOAM_HEX, FOAM_WEIGHT, FRESNEL_WEIGHT, FRESNEL_POWER, GLINT_LOBE, NIGHT_DESAT, NIGHT_EMISSIVE_DIM,
} from './oceanLook.js';

// The ocean's material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so render/Ocean.jsx's GLSL
// patch is written here again as nodes, from the same tables: the Gerstner waves from world/oceanProfile.js's WAVES
// (gerstnerGlsl's twin), the foam on crests and steep faces, and render/oceanLook.js's foam albedo, sky Fresnel and
// key glint. Only the WebGPU path imports this module (render/webgpuRenderer.js), so three's node build stays out of
// the boot bundle.

const TSL_OPS = { float, vec3, cos, sin, inversesqrt };

/**
 * world/oceanProfile.js gerstnerGlsl's gerstnerWave: the displacement and unit normal at world (x, z) `p` (a vec2 node)
 * at time `t`. `ops` supplies the arithmetic: three's TSL by default, or plain numbers for the parity test, which holds
 * these terms against gerstnerDisplace and gerstnerNormal.
 */
export function gerstnerNode(p, t, { waves = WAVES, q = STEEPNESS, ops = TSL_OPS, cell = null, swell = null } = {}) {
  let dx = ops.float(0); let dz = ops.float(0); let h = ops.float(0);
  let nx = ops.float(0); let nz = ops.float(0); let ny = ops.float(1);
  for (const [dirX, dirZ, wl, amp, spd] of waves) {
    const l = Math.hypot(dirX, dirZ) || 1;
    const wx = dirX / l; const wz = dirZ / l;
    const k = (Math.PI * 2) / wl;
    const wa = k * amp;
    const ph = p.x.mul(wx).add(p.y.mul(wz)).mul(k).add(t.mul(spd * k));
    // `cell`, the width of the sheet's cells there, leaves out the waves it is too wide for; `swell` is how high the sea runs.
    const a = cell ? clamp(float(CELL_KEEP).sub(cell.mul(CELL_LOSE / wl)), 0, 1).mul(swell).toVar() : null;
    const c = (a ? ops.cos(ph).mul(a) : ops.cos(ph)).toVar(); const s = (a ? ops.sin(ph).mul(a) : ops.sin(ph)).toVar();
    dx = dx.add(c.mul(q * amp * wx)); dz = dz.add(c.mul(q * amp * wz)); h = h.add(s.mul(amp));
    nx = nx.sub(c.mul(wx * wa)); nz = nz.sub(c.mul(wz * wa)); ny = ny.sub(s.mul(q * wa));
  }
  const il = ops.inversesqrt(nx.mul(nx).add(ny.mul(ny)).add(nz.mul(nz)));
  return { disp: ops.vec3(dx, h, dz).toVar('gDisp'), nrm: ops.vec3(nx.mul(il), ny.mul(il), nz.mul(il)).toVar('gNrm') };
}

/**
 * A lit standard node material that adds the ocean's sky Fresnel and key glint to the lit colour, before fog, where the
 * GLSL patch put them (after opaque_fragment). three applies a material's outputNode after the fog, so they go in
 * setupOutput instead. Foam is matte, so it suppresses both.
 */
export class OceanNodeMaterial extends MeshStandardNodeMaterial {
  constructor(params, u, foam) {
    super(params);
    this.oceanUniforms = u;
    this.foam = foam;
  }

  setupOutput(builder, outputNode) {
    const u = this.oceanUniforms;
    const clear = float(1).sub(this.foam);
    const n = normalize(normalView);
    const v = positionViewDirection;
    const fres = pow(float(1).sub(max(dot(n, v), 0)), FRESNEL_POWER);
    const sky = mix(outputNode.rgb, u.skyHorizon, fres.mul(FRESNEL_WEIGHT).mul(clear));
    const key = normalize(cameraViewMatrix.mul(vec4(u.uKeyDir, 0)).xyz);
    const glint = smoothstep(GLINT_LOBE[0], GLINT_LOBE[1], dot(reflect(v.negate(), n), key));
    return super.setupOutput(builder, vec4(sky.add(u.uKeyLight.mul(glint).mul(clear)), outputNode.a));
  }
}

/**
 * The ocean's node material, the twin of Ocean.jsx's classic material. Its uniforms are `userData.shader.uniforms`,
 * under the classic patch's names (render/oceanLook.js oceanLookUniforms plus uTime and uCenter), so Ocean's per-frame
 * writes and writeOceanLight reach them.
 */
export function createOceanNodeMaterial({ time = 0 } = {}) {
  const u = {
    uTime: uniform(time),
    uCenter: uniform(new THREE.Vector2()),
    uCalm: uniform(new THREE.Vector4(1e6, 1e6, 0, 1)),
    skyHorizon: uniform(new THREE.Color(0.6, 0.75, 0.9)),
    uKeyDir: uniform(new THREE.Vector3(0, 1, 0)),
    uKeyLight: uniform(new THREE.Color(0, 0, 0)),
    uFoamColor: uniform(new THREE.Color(FOAM_HEX)),
    uNight: uniform(0),
  };
  // The plane is rotated -90deg about X, so local (x, y) is world (x, -z): sample at the world point, then map the
  // displacement and the normal back into plane-local axes. The waves read the undisplaced grid point, so nothing
  // compounds frame to frame.
  const at = u.uCenter.add(vec2(positionGeometry.x, positionGeometry.y.negate()));
  const swell = mix(float(CALM_WAVES), 1, smoothstep(u.uCalm.z, u.uCalm.w, at.sub(u.uCalm.xy).length()));
  const g = gerstnerNode(at, u.uTime, { cell: attribute('aCell', 'float'), swell });
  // Foam where real foam is: on the crests and on the steep faces, where the water actually breaks.
  const crest = smoothstep(0.85, 1.75, g.disp.y);
  const slope = smoothstep(0.05, 0.22, float(1).sub(g.nrm.y));
  const foam = varying(min(1, crest.mul(0.85).add(slope.mul(0.5))), 'vFoam');
  const oFoam = clamp(foam, 0, 1).mul(FOAM_WEIGHT);

  const material = new OceanNodeMaterial({ ...OCEAN_SURFACE, flatShading: false, transparent: true, opacity: 0.93 }, u, oFoam);
  material.positionNode = Fn(() => {
    normalLocal.assign(vec3(g.nrm.x, g.nrm.z.negate(), g.nrm.y));
    return vec3(positionGeometry.x.add(g.disp.x), positionGeometry.y.sub(g.disp.z), g.disp.y);
  })();
  // Foam goes into the albedo before lighting, so the light rig lights it: white by day, moonlit grey at night.
  // By night the water gives up chroma and glow first (oceanLook.js NIGHT_DESAT), as the classic patch does.
  const water = mix(materialColor.rgb, vec3(dot(materialColor.rgb, vec3(0.2126, 0.7152, 0.0722))), u.uNight.mul(NIGHT_DESAT));
  material.colorNode = vec4(mix(water, u.uFoamColor, oFoam), 1);
  material.emissiveNode = materialEmissive.mul(float(1).sub(u.uNight.mul(NIGHT_EMISSIVE_DIM))).mul(float(1).sub(oFoam));
  material.userData.shader = { uniforms: u };
  material.name = 'ocean (node)';
  return material;
}
