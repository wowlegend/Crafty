import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, dot, float, fract, mix, normalize, normalWorld, positionLocal, positionWorld, pow, sin, time, varying, vec3 } from 'three/tsl';

/** What ore is made of (oreShapes.ts): one material for every kind. A place's own numbers come with it: `iHit` how hard it was struck just now, 1 dying away,
 *  and where in its breath it is. A spear is lit from inside: brightest where the eye looks deep into it, a clear edge round it. */
export function createOreMaterial() {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  const ore = varying(attribute('aOre', 'vec3'), 'vOre'), hit = varying(attribute('iHit', 'vec2'), 'vHit').setInterpolation('flat');
  const paint = varying(attribute('color', 'vec3'), 'vOrePaint');
  const glow = ore.x, metal = ore.y, along = ore.z;
  const eye = normalize(cameraPosition.sub(positionWorld)), facing = dot(normalize(normalWorld), eye).abs();
  // Flaws in it, which catch as the eye moves.
  const q = positionLocal.mul(vec3(9, 4, 9)).add(eye.mul(1.6)), flaw = sin(q.x.add(q.y)).mul(sin(q.z.sub(q.y.mul(1.7)))).mul(0.5).add(0.5);
  const breath = float(1).add(sin(time.mul(1.4).add(hit.y)).mul(0.14));
  const deep = pow(facing, 1.6).mul(0.85).add(pow(float(1).sub(facing), 3).mul(0.5)).add(flaw.mul(0.28));
  m.colorNode = paint;
  m.metalnessNode = metal;
  m.roughnessNode = mix(float(0.16), float(0.4), fract(hit.y.mul(7.1))).add(metal.mul(0.14));
  m.emissiveNode = paint.mul(glow.mul(deep).mul(breath).mul(2.3).add(0.03).add(hit.x.mul(0.8).mul(along.mul(0.6).add(0.6))));
  // Of the sky it keeps only a breath: it stands under the ground, where the land itself is lit by its own numbers (world/caves/light.ts).
  m.aoNode = float(0.12);
  return m;
}
