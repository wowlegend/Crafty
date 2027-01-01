// bodyLight.ts: how light falls on somebody. Beside three's own, a body baked with `_matter` (scripts/art/sculpt/bake.py) says at each corner what
// of it is skin, cloth and hair. Light goes in through skin and comes out red a little further round, so a cheek turns into its shade
// through a blush and not at a line; cloth has a nap that catches it at the edges; and a lock of hair shines in a streak across its strands.
import { PhysicalLightingModel, type NodeBuilder } from 'three/webgpu';
import { attribute, cameraWorldMatrix, dFdx, dFdy, diffuseColor, float, max, mix, normalView, normalViewGeometry, normalWorld, positionView, positionViewDirection, positionWorld, renderGroup, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import { Color } from 'three';
import { skyFrameRef } from './mood.ts';
import { skyShareNode } from './skyLightNode.ts';
import type { Float, Vec3 } from '../types/nodes.ts';

const LAMBERT = 1 / Math.PI;
/** How far round light bleeds under skin: red goes three times as far as green. */
const BLEED = vec3(0.26, 0.11, 0.07);
/** How much of the shine three gives any surface skin throws back: it bends light less than what most things are made of. */
const SKIN_SHINE = 0.7;
/** What a meadow in the sun throws back up of the light that falls on it. */
const MEADOW = new Color(0.29, 0.285, 0.245);
/** What skin takes of the light from below: lit by it as grass and earth throw it, a face in the shade was yellow under its brows. */
const ON_SKIN = vec3(0.62, 0.54, 0.95);
/** That light now, on whatever faces the ground. Whoever stands between the eye and the sun is seen by it: by the sky's alone their legs were black. */
const thrown = uniform(new Color()).setGroup(renderGroup).onRenderUpdate((_, self) => {
  const f = skyFrameRef.current;
  self.value.copy(f.keyColor).multiply(MEADOW).multiplyScalar(f.keyIntensity * Math.max(0, f.keyDir[1]) ** 0.6);
});
interface Lit { directDiffuse: Vec3; directSpecular: Vec3; indirectDiffuse: Vec3; indirectSpecular: Vec3 }

/** Whether this body says at its corners what it is made of. */
export const alive = (builder: NodeBuilder) => !!(builder as unknown as { geometry?: { hasAttribute(n: string): boolean } }).geometry?.hasAttribute('_matter');
/** Skin, cloth and hair, a share each. */
export const matter = () => attribute<'vec4'>('_matter', 'vec4').toVarying('vMatter');
/** The way a lock runs: where its picture goes up. */
function strand(): Vec3 {
  const p = positionView, t = uv(), x = dFdx(p), y = dFdy(p);
  return x.mul(dFdy(t.y)).sub(y.mul(dFdx(t.y))).add(vec3(1e-7, 0, 0)).normalize() as unknown as Vec3;
}

export class BodyLight extends PhysicalLightingModel {
  /** The way its hair runs and its nap at this point, the same for every light: worked out once, and not again by each of a night's lamps. */
  private along: Vec3 | null = null;
  private nap: Float | null = null;
  /** How much of the screen's own occlusion it takes (skyLightNode.ts): its map has the folds and hollows already, and with both on them they were black. */
  readonly shades = 0.5;

  override start(builder: NodeBuilder) {
    if (alive(builder)) {
      const edge = float(1).sub(normalView.dot(positionViewDirection).clamp());
      this.along = strand().toVar('hairRuns') as unknown as Vec3;
      this.nap = edge.mul(edge).mul(edge).mul(0.55).mul(matter().y).toVar('clothNap') as unknown as Float;
    }
    super.start(builder);
  }

  override direct(input: Parameters<PhysicalLightingModel['direct']>[0], builder: NodeBuilder) {
    if (!alive(builder)) return void super.direct(input, builder);
    const { lightDirection, lightColor, reflectedLight } = input as unknown as { lightDirection: Vec3; lightColor: Vec3; reflectedLight: Lit };
    const before = vec3(reflectedLight.directSpecular).toVar(), m = matter();
    super.direct(input, builder);
    reflectedLight.directSpecular.subAssign(reflectedLight.directSpecular.sub(before).mul(m.x).mul(1 - SKIN_SHINE));
    const nl = normalView.dot(lightDirection), lit = nl.clamp();
    const bled = nl.add(BLEED).div(BLEED.add(1)).clamp().sub(lit).max(0);
    const soft = mix(nl, normalViewGeometry.dot(lightDirection), 0.6).add(0.35).div(1.35).clamp().sub(lit);
    const nap = this.nap!.mul(nl.mul(0.5).add(0.5).clamp());
    const colour = diffuseColor.rgb.mul(lightColor).mul(LAMBERT);
    reflectedLight.directDiffuse.addAssign(colour.mul(bled.mul(m.x).add(nap).add(soft.mul(m.y))));
    const h = lightDirection.add(positionViewDirection).normalize(), along = this.along!.dot(h), across = max(float(1).sub(along.mul(along)), 0);
    const streak = across.pow(26).mul(0.10).mul(lit.mul(0.8).add(0.2)).mul(m.z);
    reflectedLight.directSpecular.addAssign(lightColor.mul(diffuseColor.rgb.mul(1.6).add(0.10)).mul(streak));
  }

  override indirect(builder: NodeBuilder) {
    const { irradiance } = (builder as unknown as { context: { irradiance: Vec3 } }).context;
    // A whole meadow is a wide soft lamp: it lights an arm from below, not each fold of its sleeve, which was striped with yellow.
    // Worked out here: three would hand it over from the corners, and a card takes no more from those (crowdNodeMaterial.ts).
    const under = mix(normalWorld.y, (cameraWorldMatrix.mul(vec4(normalViewGeometry, 0)) as unknown as Vec3).y, 0.75);
    irradiance.addAssign(thrown.mul(smoothstep(0.9, -0.7, under)).mul(skyShareNode(positionWorld as unknown as Vec3)));
    if (alive(builder)) irradiance.mulAssign(mix(vec3(1), ON_SKIN, smoothstep(0.5, -0.8, normalWorld.y).mul(matter().x.add(matter().y.mul(0.6)).min(1))));
    super.indirect(builder);
    if (!alive(builder)) return;
    const { reflectedLight } = (builder as unknown as { context: { reflectedLight: Lit } }).context, m = matter();
    reflectedLight.indirectDiffuse.mulAssign(vec3(1).add(vec3(0.26, 0.07, 0.02).mul(m.x)));
    // Hair mirrors its neighbours far more than the sky: as a plain surface, red hair in the shade was blue.
    reflectedLight.indirectSpecular.mulAssign(float(1).sub(m.z.mul(0.82)).sub(m.y.mul(0.35)));
  }
}
