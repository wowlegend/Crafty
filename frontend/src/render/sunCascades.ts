// The sun's shadow in cascades (three r187's CSMShadowNode, WebGPU only): a small map close to the eye and wider ones
// behind it, so a block's shadow edge at the feet is drawn by several texels while the far ground still has a shadow.
// One map over the whole loaded square, as before, spent 6 to 14 texels a metre everywhere (render/quality.js
// shadowMapSize over (renderDistance + 0.5) x 32 m), so the shadows nearest the eye were the coarsest the game showed.

import type { DirectionalLight, DirectionalLightShadow, Object3D } from 'three';
import type { CSMShadowNode, CSMShadowNodeData } from 'three/addons/csm/CSMShadowNode.js';
import type { Tier } from './tierGovernor.ts';

/** Where each cascade ends, in metres from the eye along the view; the last is the shadow's reach. Every cascaded
 *  tier has CASCADE_COUNT, so a change between them moves the splits and the map size in place and rebuilds no shader.
 *  Low and med keep the one map: three cascades are three shadow passes a frame, and under Chromium's software WebGPU
 *  they took med from about 3 fps to 1.2 in the frame-cap e2e, where the tier governor then never stepped down. Med
 *  joins once a real GPU's frame cost is read (registry REVIEW:webgpu:taau-frame-cost). */
export const CASCADE_COUNT = 3;
export const CASCADE_SPLITS: Readonly<Record<Tier, readonly number[] | null>> = {
  low: null,
  med: null,
  high: [10, 28, 72],
};
/** How far behind the view each cascade's shadow camera starts, so a caster up a hillside behind it still casts:
 *  CSMShadowNode's own default, inside the sun shadow camera's 400 m `far` (GameScene shadowConfig). */
export const CASCADE_LIGHT_MARGIN = 200;

/** The vertical field of view the cascades are sized for, whatever the camera's is as they are: a little over play's 75, so
 *  a sprint or a fall stays inside them, at a twelfth of their sharpness. The title films at 46, and maps sized then left the
 *  sides of the view with no shadow for the whole session. */
export const CASCADE_FOV_DEG = 80;
/** The screen shape the widths are judged on. */
export const JUDGED_ASPECT = 16 / 9;

// render/webgpuRenderer.js installs the cascades' maker here after init (render/sunCascadesNode.js): three's WebGPU
// build stays out of the boot chunk, and under the WebGL renderer there is no maker and the sun keeps its one map.
/** The splits in force, read through this so that a tier change moves them in place. */
export interface LiveSplits { splits: readonly number[] }
/** What stands in for the light where only its place and aim are read. */
export type ShadowStand = Object3D & { target: Object3D };
type MakeCascades = (light: DirectionalLight, live: LiveSplits, stand: ShadowStand) => CSMShadowNode;
let makeCascades: MakeCascades | null = null;
let soften: ((shadow: DirectionalLightShadow) => void) | null = null;
/** The soft edge of the sun's shadow (render/sunShadowFilter.ts), for a tier's one map as for the cascades. */
export function setShadowSoftener(fn: typeof soften) { soften = fn; }
export function softenShadow(shadow: DirectionalLightShadow | null | undefined) {
  if (!shadow) return;
  if (soften) soften(shadow);
  else shadow.bias = -0.0001;
}
export function setSunCascadeFactory(make: MakeCascades | null) { makeCascades = make; }
export const sunCascadeFactory = () => makeCascades;

/**
 * Free a cascades node and the shadow maps of its lights. three's CSMShadowNode.dispose (r187) takes its lights out of
 * the scene but leaves each cascade's ShadowNode and its shadow target on the GPU, so every mount of the cascades (a
 * tier change onto high) left three maps and their depth behind. Each light's shadow holds its map (ShadowNode sets
 * `shadow.map`); the per-cascade ShadowNodes (CSMShadowNode's `_shadowNodes`, r187) hold their shadow materials.
 */
export function disposeCascades(node: CSMShadowNode & { _shadowNodes?: { dispose?(): void }[] }) {
  for (const light of node.lights ?? []) light.shadow?.dispose();
  for (const sn of node._shadowNodes ?? []) sn.dispose?.();
  node.dispose();
}

/** PURE. The data CSMShadowNode is built with: its splits are read through `live`, so a tier change moves them in place. */
export function cascadeData(live: LiveSplits): CSMShadowNodeData {
  return {
    cascades: CASCADE_COUNT,
    maxFar: live.splits.at(-1),
    mode: 'custom',
    lightMargin: CASCADE_LIGHT_MARGIN,
    customSplitsCallback: (count, near, far, breaks) => writeBreaks(live.splits, far, breaks),
  };
}

/**
 * PURE. CSMShadowNode's custom splits for a tier: each split as a share of the shadow's reach, as `breaks` wants them.
 * @param splits metres, ascending; the last is the reach
 * @param far    the reach CSMShadowNode clamps to (min of the camera's far and its maxFar)
 * @param target CSMShadowNode's `breaks`, filled in place
 */
export function writeBreaks(splits: readonly number[], far: number, target: number[]) {
  for (const d of splits) target.push(Math.min(1, d / far));
  target[target.length - 1] = 1;
  return target;
}

/**
 * PURE. The width CSMShadowNode gives a cascade's square shadow camera (its _updateShadowBounds without the fade
 * margin): the longer of the far plane's diagonal and the diagonal from the near plane's corner to the far plane's
 * opposite one, for the slice of the view between `near` and `far`.
 */
export function cascadeWidth(near: number, far: number, fovDeg = CASCADE_FOV_DEG, aspect = JUDGED_ASPECT) {
  const t = Math.tan((fovDeg * Math.PI) / 360);
  const hn = near * t, wn = hn * aspect, hf = far * t, wf = hf * aspect;
  const acrossFar = 2 * Math.hypot(wf, hf);
  const acrossSlice = Math.hypot(wf + wn, hf + hn, far - near);
  return Math.max(acrossFar, acrossSlice);
}

/**
 * @internal Read by the cascade tests to hold each tier's sharpness; the game needs only the splits.
 * PURE. Texels a metre in each cascade of a tier, nearest first, for a map `mapSize` texels wide.
 */
export function cascadeTexelsPerMetre(splits: readonly number[], mapSize: number, cameraNear = 0.1) {
  return splits.map((far, i) => mapSize / cascadeWidth(i === 0 ? cameraNear : splits[i - 1], far));
}
