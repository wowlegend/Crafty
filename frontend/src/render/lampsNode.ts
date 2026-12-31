// The lamps of a scene, by one loop over those that are lit. three writes a light of its own into every lit shader for each point
// light that is mounted, dark or not: at high quality the pool's six and the hearth's (lightPool.tsx) were added up at every point
// of the picture through a day in which none of them shone, and one lamp more or fewer built every lit shader again. Here the
// shader knows an array and how many of it to read, and a lamp out of reach is left at its distance. (three's own way of this is
// examples/jsm/lighting/DynamicLighting.js, which gives each scene three arrays and keeps the dark ones in them.)
import { Node, NodeUpdateType, Vector3, Vector4, type Light, type NodeBuilder, type NodeFrame, type PointLight } from 'three/webgpu';
import { If, Loop, getDistanceAttenuation, positionView, renderGroup, uniform, uniformArray, vec3 } from 'three/tsl';

/* eslint-disable @typescript-eslint/no-explicit-any -- three's types stop short of a lighting model's arguments */
type N = any;

/** The most that are ever lit at once: the pool's, the hearth's, and what a mission hangs up. The nearest win. */
export const LAMPS = 16;
/** A lamp is as large as this: nothing is lit more by one that comes nearer. By a point's law a wall at its glass took a hundred times what a wall a metre off did, and
 *  with the glow of that the whole picture went white, for as long as a lantern rose through a rock. */
export const LAMP_BODY_M = 0.55;
const _at = new Vector3();

/** A light that may go in the array: no shadow and no look of its own. */
export const isLamp = (light: Light) => (light as PointLight).isPointLight === true && !light.castShadow;

export class LampsNode extends Node {
  static get type() { return 'LampsNode'; }
  /** Some have been here: from then on every shader has the loop, and none is built again for the next. */
  any = false;
  /** The scene's, as three hands them over for each render of it. */
  readonly lamps: PointLight[] = [];
  /** Two to a lamp: where it is from the eye and how far it reaches; its light and how that falls off. */
  private readonly told = Array.from({ length: LAMPS * 2 }, () => new Vector4());
  private readonly lit: { lamp: PointLight; x: number; y: number; z: number; away: number }[] = [];
  readonly lampsNode: N = (uniformArray(this.told, 'vec4') as N).setGroup(renderGroup);
  readonly countNode: N = (uniform(0, 'int') as N).setGroup(renderGroup);

  constructor() {
    super();
    this.updateType = NodeUpdateType.RENDER;
  }

  override isCacheable() { return false; }

  /** How many are lit, once a render. */
  override update({ camera }: NodeFrame): undefined {
    const { lit } = this;
    lit.length = 0;
    for (const lamp of this.lamps) {
      if (lamp.intensity <= 0) continue;
      const { x, y, z } = _at.setFromMatrixPosition(lamp.matrixWorld).applyMatrix4(camera!.matrixWorldInverse);
      lit.push({ lamp, x, y, z, away: Math.hypot(x, y, z) - lamp.distance });
    }
    if (lit.length > LAMPS) lit.sort((a, b) => a.away - b.away).length = LAMPS;
    lit.forEach(({ lamp: { color, intensity, distance, decay }, x, y, z }, i) => {
      this.told[i * 2]!.set(x, y, z, distance);
      this.told[i * 2 + 1]!.set(color.r * intensity, color.g * intensity, color.b * intensity, decay);
    });
    this.countNode.value = lit.length;
    return undefined;
  }

  override setup(builder: NodeBuilder) {
    const context = builder.context as N, { lightingModel, reflectedLight } = context, here: N = context.positionView || positionView;
    const directDiffuse = vec3(0).toVar('lampDiffuse'), directSpecular = vec3(0).toVar('lampSpecular');
    Loop(this.countNode, ({ i }: { i: N }) => {
      const place: N = this.lampsNode.element(i.mul(2)), light: N = this.lampsNode.element(i.mul(2).add(1)), reach: N = place.w;
      const way: N = place.xyz.sub(here).toVar(), far: N = way.length().toVar();
      If(reach.lessThanEqual(0).or(far.lessThan(reach)), () => {
        const lightDirection = way.div(far.max(1e-4)).toVar();
        const lightColor = light.rgb.mul((getDistanceAttenuation as N)({ lightDistance: far.mul(far).add(LAMP_BODY_M ** 2).sqrt(), cutoffDistance: reach, decayExponent: light.w })).toVar();
        lightingModel.direct({ lightDirection, lightColor, lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse, directSpecular } }, builder);
      });
    });
    reflectedLight.directDiffuse.addAssign(directDiffuse);
    reflectedLight.directSpecular.addAssign(directSpecular);
    return undefined as N;
  }
}
