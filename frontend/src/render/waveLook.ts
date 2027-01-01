// The look of the wave that never fell (world/standingWave.ts): ice as deep and green as the sea it was. Light comes through it where it is thin, at its lip, and hardly
// at all at its foot; foam lies on it in torn lace and cracks stand inside it, deeper the more one looks across them. Where the fire's light met it, in the middle of its
// face, it is broken like a pane, with gold in every crack.
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, If, attribute, atan, cameraPosition, cameraViewMatrix, clamp, dot, float, length, log2, max, mix, normalize, positionWorld, pow, reflect, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { cloths } from '../world/farLandMaps.ts';
import { hexLinear } from '../world/farPalette.ts';
import { runAt, SIZE, STRUCK } from '../world/standingWave.ts';
import { aurora, auroraNow } from './aurora.ts';
import type { Tier } from './tierGovernor.ts';
import { seams } from './seams.ts';
import { peakThrough } from './skyLightNode.ts';
import { skyAlong, water } from './waterNodes.ts';
import { windTime } from './windNode.ts';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';

const c3 = (hex: string) => vec3(...hexLinear(hex)) as unknown as Vec3;
/** How far the nearest seam is, where `on` says that anybody would see one: they are dear, and a third of the ice has none. */
const seamWhere = Fn(([at, on]: [Vec2, Float]) => {
  const place = at.toVar(), seen = on.toVar(), edge = float(9).toVar();
  If(seen.greaterThan(0), () => { edge.assign(seams(place).x); });
  return edge;
});
const STRUCK_A = STRUCK.a * SIZE, STRUCK_RUN = runAt(STRUCK.a, STRUCK.v);

export function waveIce(tier: Tier) {
  const plain = tier === 'low', m = new MeshStandardNodeMaterial({ metalness: 0 }), ice = varying(attribute<'vec4'>('ice', 'vec4')) as unknown as Vec4, across = ice.x, run = ice.y, thin = ice.z, foam = ice.w, faces = normalize(varying(attribute<'vec3'>('normal', 'vec3'))) as unknown as Vec3;
  const look = normalize(positionWorld.sub(cameraPosition)).toVar() as Vec3, far = length(positionWorld.sub(cameraPosition)), close = smoothstep(150, 30, far).toVar();
  // The water ran up its face: everything on it is drawn out along that.
  const at = vec2(across.add(run.mul(0.06)), run), broad = texture(cloths.cloth, at.div(vec2(23, 61))).toVar(), fine = texture(cloths.cloth, at.div(vec2(5.3, 17)).add(broad.rb.mul(0.12))).toVar(), grain = texture(cloths.cloth, at.div(vec2(1.7, 3.9))).toVar();
  // By arm's reach there is more in it: bubbles in strings, and its skin is not smooth.
  const reach = smoothstep(15, 3, far).toVar(), tiny = texture(cloths.cloth, at.div(vec2(0.41, 0.73)).add(grain.rb.mul(0.2))).toVar(), beads = smoothstep(0.6, 0.74, tiny.a).mul(fine.b.add(0.2)).mul(reach);
  // Close by it lies in patches; from afar those were white speckles all over its back, and there it lies in the long furrows that the water ran down.
  const wide = smoothstep(35, 130, far).toVar(), furrow = texture(cloths.cloth, at.div(vec2(61, 410)).add(broad.rg.mul(0.03))).toVar();
  const snow = smoothstep(wide.mul(0.19).add(0.5), wide.mul(0.05).add(0.78), faces.y.add(mix(broad.b.sub(0.5).mul(0.6).add(grain.r.sub(0.5).mul(0.2)), furrow.b.sub(0.5).mul(1.1).add(broad.b.sub(0.5).mul(0.1)), wide))).mul(smoothstep(0.95, 0.6, thin))
    .mul(float(1).sub(smoothstep(0.95, 0.99, faces.y).mul(smoothstep(0.54, 0.44, broad.b.mul(0.55).add(fine.r.mul(0.3)).add(grain.b.mul(0.15)))))).toVar(); // the wind has swept its floor bare here and there
  const n = normalize(faces.add(vec3(fine.r.sub(0.5), grain.b.sub(0.5).mul(0.6), fine.b.sub(0.5)).mul(mix(float(0.42), float(0.2), snow))).add(vec3(tiny.r.sub(0.5), tiny.g.sub(0.5), tiny.b.sub(0.5)).mul(reach.mul(0.5)))).toVar() as Vec3;
  // Lace: what is left of foam between round holes that the water pulled open, thick at the crest and torn farther down.
  const torn = smoothstep(0.44, 0.72, broad.a.mul(0.6).add(foam.mul(0.8)).add(fine.a.mul(0.2))).toVar();
  const lace = smoothstep(0.16, 0.02, seamWhere(at.div(vec2(2.3, 4.6)).add(broad.rg.sub(0.5).mul(2.2)).add(fine.rb.sub(0.5).mul(0.7)), torn.mul(snow.lessThan(0.98).select(1, 0)))).mul(torn);
  const white = clamp(max(lace.mul(0.85), smoothstep(0.62, 0.95, foam.add(fine.a.sub(0.5).mul(0.55)).add(grain.a.sub(0.5).mul(0.25)))), 0, 1).mul(mix(float(0.36), float(1), close)).toVar();
  // Cracks that stand inside it: the same ones once more a little way in, along the look.
  const into = vec2(dot(look, vec3(faces.z, 0, faces.x.negate())), look.y.negate()).mul(1.6), within = plain ? float(0) : smoothstep(0.035, 0, seamWhere(at.div(vec2(7.1, 9.3)).add(into.div(vec2(7.1, 9.3))).add(broad.b.mul(1.3)), close.mul(snow.lessThan(0.98).select(1, 0)))).mul(fine.g.mul(0.9).add(0.1)).mul(close).mul(0.55);
  const deep = clamp(float(1).sub(thin).add(broad.r.sub(0.5).mul(0.9)), 0, 1).toVar();
  // Most of the light that meets ice goes into it: with the sun full on its lip that is no white wall.
  const body = mix(mix(c3('#4FB3AC'), c3('#1C8C93'), smoothstep(0, 0.45, deep)), c3('#0B4258'), smoothstep(0.4, 1, deep)) as Vec3;
  m.colorNode = mix(mix(body, c3('#DDF6F2'), max(max(white, within), beads.mul(0.6))), c3('#EDF3FA'), snow);
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(n, 0)).xyz);
  m.roughnessNode = mix(mix(float(0.24), float(0.55), white), float(0.95), snow);
  m.aoNode = mix(float(0.55), float(1), max(thin, smoothstep(0.1, 0.9, faces.y))).max(snow);

  // The sun and the sky behind it shine through: the sun's own way through it is bright, and the whole lip glows at noon.
  const behind = pow(max(dot(look, water.keyDir), 0), 2.5), over = max(water.keyDir.y, 0), edge = pow(float(1).sub(max(dot(n, look.negate()), 0)), 5).mul(0.8).add(0.03);
  const tint = mix(c3('#0A7F86'), c3('#7FF5DC'), thin) as Vec3, sun = (water.sunLight as unknown as Vec3).mul(behind.mul(0.85).add(over.mul(0.1)).add(0.03)), sky = (water.skyLight as unknown as Vec3).mul(0.3);
  const through = tint.mul(sun.mul(thin.mul(thin).mul(0.9).add(0.16)).add(sky.mul(thin.mul(0.7).add(0.6)))).mul(fine.a.mul(0.5).add(0.72)).mul(white.mul(0.45).oneMinus());
  // The last red of the day, that is on the peaks, goes into its crest too: what is lit from outside alone stays green ice.
  const last = peakThrough(positionWorld.y).mul(mix(c3('#FF9A86'), c3('#FFD9C4'), fine.a)).mul(thin.mul(0.5).add(0.16)).mul(fine.a.mul(0.5).add(0.72)) as Vec3;
  const wave = sin(run.mul(0.13).add(windTime.mul(0.5)).add(broad.r.mul(9))).mul(0.5).add(0.5) as Float, lights = mix(c3('#19F2A6'), c3('#7E58FF'), smoothstep(0.35, 0.75, broad.b)).mul(wave.mul(wave).mul(0.5).add(0.1)).mul(fine.a.mul(0.8).add(0.3)).mul(auroraNow).mul(thin.mul(0.6).add(0.35));
  const back = reflect(look, n).toVar() as Vec3, mirror = skyAlong(back).add(aurora.node(back).mul(auroraNow)).mul(edge).mul(white.oneMinus());
  // A pane that was struck: long splinters out from one place, smaller the nearer to it.
  const d = vec2(across.sub(STRUCK_A), run.sub(STRUCK_RUN)).toVar(), r = length(d).max(0.05).toVar(), star = seamWhere(vec2(log2(r).mul(0.7), atan(d.y, d.x).mul(2.5465)).add(fine.rb.sub(0.5).mul(0.16)).add(40), float(46).sub(r)).mul(r);
  const gold = smoothstep(float(0.2).add(far.mul(0.0024)), 0, star.sub(0.03)).mul(smoothstep(46, 6, r.add(broad.r.mul(20)))).toVar(), halo = smoothstep(32, 0, r).pow(2).mul(0.12);
  m.emissiveNode = (through.add(last).add(mirror).add(lights) as Vec3).mul(snow.oneMinus()).add((c3('#FFB23E') as Vec3).mul(gold.mul(2.6).add(halo)));
  m.name = `standing wave (${tier})`;
  return m;
}
