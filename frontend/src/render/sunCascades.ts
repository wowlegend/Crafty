// sunCascades.ts: the sun's shadow in cascades (three r187's CSMShadowNode): a small map close to the eye and wider ones behind it, so a
// shadow's edge at the feet is drawn by several texels while the far ground still has a shadow.
import type { Object3D } from 'three';
import type { CSMShadowNode, CSMShadowNodeData } from 'three/addons/csm/CSMShadowNode.js';
import type { Tier } from './tierGovernor.ts';

/** Where each cascade ends, in metres from the eye along the view; the last is the shadow's reach. Every cascaded tier has CASCADE_COUNT,
 *  so a change between them rebuilds no shader. Low and med keep the one map: three cascades are three shadow passes a frame. */
export const CASCADE_COUNT = 3;
export const CASCADE_SPLITS: Readonly<Record<Tier, readonly number[] | null>> = {
  low: null,
  med: null,
  high: [10, 28, 72],
};
/** How far behind the view each cascade's shadow camera starts, so a caster up a hillside behind it still casts:
 *  CSMShadowNode's own default, inside the sun shadow camera's 400 m `far` (GameScene shadowConfig). */
const CASCADE_LIGHT_MARGIN = 200;

/** The vertical field of view the cascades are sized for, whatever the camera's is as they are: a little over play's 75, so
 *  a sprint or a fall stays inside them, at a twelfth of their sharpness. The title films at 46, and maps sized then left the
 *  sides of the view with no shadow for the whole session. */
export const CASCADE_FOV_DEG = 80;
/** The splits in force, read through this so that a tier change moves them in place. */
export interface LiveSplits { splits: readonly number[] }
/** What stands in for the light where only its place and aim are read. */
export type ShadowStand = Object3D & { target: Object3D };
/** Free a cascades node and the shadow maps of its lights, which three's CSMShadowNode.dispose (r187) leaves on the card. */
export function disposeCascades(node: CSMShadowNode & { _shadowNodes?: { dispose?(): void }[] }) {
  for (const light of node.lights ?? []) light.shadow?.dispose();
  for (const sn of node._shadowNodes ?? []) sn.dispose?.();
  node.dispose();
}

/** The data CSMShadowNode is built with: its splits are read through `live`, so a tier change moves them in place. */
export function cascadeData(live: LiveSplits): CSMShadowNodeData {
  return {
    cascades: CASCADE_COUNT,
    maxFar: live.splits.at(-1),
    mode: 'custom',
    lightMargin: CASCADE_LIGHT_MARGIN,
    customSplitsCallback: (count, near, far, breaks) => writeBreaks(live.splits, far, breaks),
  };
}

/** CSMShadowNode's custom splits for a tier: `splits` in metres as shares of the reach it clamps to, `far`, written into its `breaks`. */
function writeBreaks(splits: readonly number[], far: number, target: number[]) {
  for (const d of splits) target.push(Math.min(1, d / far));
  target[target.length - 1] = 1;
  return target;
}
