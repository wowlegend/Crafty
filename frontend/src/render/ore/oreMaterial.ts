import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { Fn, attribute, cross, dFdx, dFdy, dot, float, fract, fwidth, max, min, mix, modelNormalMatrix, mx_noise_float, normalLocal, normalView, normalize, positionLocal, positionView, positionViewDirection, pow, sin, smoothstep, step, time, varying, vec3 } from 'three/tsl';

// What ore is made of (oreShapes.ts): one material for every kind. A place's own numbers come with it: `iHit` how hard it was struck just now,
// 1 dying away, and where in its breath it is. A crystal is lit from inside: cloudy, brightest where the eye looks deep into it, darker and redder
// down to the rock it stands in, its edges worn. The rock has the light of the crystals.

/** `grain`: how fine rock and crystal are flecked, a metre; `lines`: the lines a crystal grew by, radians a metre; `edge`: how wide an edge is worn,
 *  metres, and how `pale`; `sunk`: how far up it is dark from the rock it stands in, of its height; the rest is how much light comes from where. */
const LOOK = { grain: 6.5, lines: 150, edge: 0.008, pale: 0.55, sunk: 0.4, cloud: 4.6, depth: 0.3, rim: 0.1 } as const;
type Float = Node<'float'>;

/** The way a face looks with `height` (metres) worked into it. */
const carved = Fn(([height]: [Float]) => {
  const x = dFdx(positionView), y = dFdy(positionView), a = cross(y, normalView), b = cross(normalView, x), area = dot(x, a);
  return normalize(normalView.mul(area.abs()).sub(a.mul(dFdx(height)).add(b.mul(dFdy(height))).mul(area.sign())));
});

export function createOreMaterial() {
  const m = new MeshStandardNodeMaterial();
  const ore = varying(attribute('aOre', 'vec3'), 'vOre'), hit = varying(attribute('iHit', 'vec2'), 'vHit').setInterpolation('flat');
  const paint = varying(attribute('color', 'vec3'), 'vOrePaint'), sides = varying(attribute('aEdge', 'vec3'), 'vEdge');
  const glow = ore.x, metal = max(ore.y, 0), along = ore.z, rock = step(ore.y, -0.5);
  const at = positionLocal.add(vec3(hit.y, hit.y.mul(1.7), 0)).toVar();

  const grain = mx_noise_float(at.mul(LOOK.grain)).toVar(), fine = mx_noise_float(at.mul(LOOK.grain * 3.1)).toVar();
  const turns = at.y.mul(LOOK.lines), lines = sin(turns.add(grain.mul(5))).mul(float(1).sub(smoothstep(0.4, 1.6, fwidth(turns)))).toVar(); // too fine to draw from afar
  const edge = min(sides.x, min(sides.y, sides.z)).add(fine.mul(0.006));
  const worn = float(1).sub(smoothstep(0, LOOK.edge, edge)).toVar();
  const height = mix(lines.mul(0.0016).add(fine.mul(0.0022)), grain.mul(0.03).add(fine.mul(0.014)), rock).sub(worn.mul(mix(float(0.004), float(0.012), rock)));
  const way = carved(height).toVar(), facing = dot(way, positionViewDirection).clamp(0, 1).toVar();

  // Into a crystal: the same cloud read twice, the second time as far in as the eye looks.
  const eye = positionViewDirection.transformDirection(modelNormalMatrix.transpose());
  const cloud = mx_noise_float(at.sub(eye.mul(0.16)).mul(vec3(7, 2.6, 7))).mul(0.5).add(0.5).toVar();
  const breath = sin(time.mul(1.4).add(hit.y)).mul(0.14).add(1);
  const deep = cloud.mul(cloud).mul(cloud).mul(LOOK.cloud).add(pow(facing, 1.5).mul(LOOK.depth)).add(worn.mul(LOOK.rim)).add(pow(float(1).sub(facing), 4).mul(0.5));
  // Rock has the light of the crystals that stand in it: from the middle and from above.
  const lit = dot(normalLocal, normalize(vec3(positionLocal.x.negate(), 0.55, positionLocal.z.negate()))).mul(0.5).add(0.5).mul(grain.mul(0.55).add(0.75)).mul(fine.mul(0.5).add(1));

  const stone = paint.mul(grain.mul(0.5).add(0.72)).mul(fine.mul(0.35).add(1)).add(worn.mul(0.05));
  const tint = paint.mul(worn.mul(LOOK.pale).mul(along.mul(0.7).add(0.3)).add(1)).add(paint.x.mul(worn).mul(0.05));
  m.colorNode = mix(tint.mul(cloud.mul(0.6).add(0.3)), stone, rock);
  m.metalnessNode = metal;
  m.roughnessNode = mix(mix(float(0.14), float(0.34), fract(hit.y.mul(7.1))).add(metal.mul(0.12)).add(fine.abs().mul(0.12)), float(0.92), rock);
  m.normalNode = way;
  // Darker where it is thin of light, and redder, down to where it goes into the rock.
  const inside = tint.mul(mix(vec3(0.62, 0.3, 0.3), vec3(1.12, 1.02, 0.92), cloud)).mul(smoothstep(-0.1, LOOK.sunk, along)).mul(glow.mul(deep).mul(breath).add(0.03).add(hit.x.mul(0.8).mul(along.mul(0.6).add(0.6))));
  m.emissiveNode = mix(inside, stone.mul(glow.mul(lit.mul(lit)).mul(1.5).add(hit.x.mul(0.25))), rock);
  // Of the sky it keeps only a breath: it stands under the ground, where the land itself is lit by its own numbers (world/caves/light.ts).
  m.aoNode = float(0.12);
  return m;
}
