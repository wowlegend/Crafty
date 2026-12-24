// The edge of the sun's shadow: sharp where a thing touches the ground and softer the farther
// the shade has come, as the sun's own width makes it. three's own filter turns five taps by a noise at every pixel,
// which leaves a shadow's edge in crumbs until many frames have settled it; this one lays its taps the same way at every
// pixel, so a still edge is a smooth line in one frame and does not crawl as the view moves.
import { Fn, If, Loop, array, float, int, ivec2, vec2, vec3, vec4, max, min, clamp, texture, reference, normalViewGeometry, cameraViewMatrix, interleavedGradientNoise, screenCoordinate, cos, sin, smoothstep } from 'three/tsl';
import * as THREE from 'three';

/* eslint-disable @typescript-eslint/no-explicit-any -- three's TSL types do not cover a shadow filter's arguments */
type N = any;

/** How fast the edge widens with the way the shade has come: the sun's half width, five times over life, as a painter softens it. */
const SPREAD = 0.05;
/** The kernel's radius in texels, at the caster and at its widest. */
export const TIGHT = 1.15;
export const WIDE = 8;
const TAPS = 12;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const disk = Array.from({ length: TAPS }, (_, i) => [Math.sqrt((i + 0.5) / TAPS) * Math.cos(i * GOLDEN), Math.sqrt((i + 0.5) / TAPS) * Math.sin(i * GOLDEN)]);
/** Where the shade's caster is looked for: the point itself and a ring. */
const RING = [[0, 0], ...Array.from({ length: 5 }, (_, i) => [Math.cos((i / 5) * 2 * Math.PI) * 0.7, Math.sin((i / 5) * 2 * Math.PI) * 0.7])];
const points = (of: number[][], by = 1): N => (array as N)(of.map(([x, y]) => vec2(x! * by, y! * by))), RINGS = points(RING, WIDE), DISK = points(disk);

/** For leaves and tufts, whose own shapes are smaller than a shadow's edge: one near step off a cross, no search. */
const CROSS = [[0, 0], [1.7, 0.6], [-0.6, 1.7], [-1.7, -0.6], [0.6, -1.7]];

export const sunShadowFilter = Fn(({ depthTexture, shadowCoord, shadow }: { depthTexture: THREE.DepthTexture; shadowCoord: N; shadow: THREE.DirectionalLightShadow }, builder: N) => {
  // Before the map is made: 16 bits over the sun's 400 m step by 6 mm, well inside fitShadowBias, for half of what 32 weigh.
  depthTexture.type = THREE.UnsignedShortType;
  if (builder.material?.userData.leafy) {
    const step: N = vec2(1).div(reference('mapSize', 'vec2', shadow));
    return CROSS.map(([x, y]) => (texture(depthTexture, shadowCoord.xy.add(vec2(x!, y!).mul(step))) as N).compare(shadowCoord.z)).reduce((a: N, b: N) => a.add(b)).div(CROSS.length);
  }
  const mapSize: N = reference('mapSize', 'vec2', shadow);
  const right: N = reference('camera.right', 'float', shadow), left: N = reference('camera.left', 'float', shadow);
  const deep: N = reference('camera.far', 'float', shadow).sub(reference('camera.near', 'float', shadow)) as N;
  const width: N = right.sub(left);
  const texel: N = width.div(mapSize.x).toVar();
  const at: N = shadowCoord.xy.toVar();
  const z: N = shadowCoord.z.toVar();
  // How the surface itself falls away from the light across the map, so that a wide kernel on a slope or a long flat wall
  // measures against the wall's own plane and never finds the wall shading itself. The shape's facing, never the relief
  // on it: a plane laid by a ridge of bark or a grain of soil dips under the surface, and each such pixel went dark.
  const facing: N = (normalViewGeometry as N).transformNormalByInverseViewMatrix(cameraViewMatrix);
  const n: N = (reference('camera.matrixWorldInverse', 'mat4', shadow) as N).mul(vec4(facing, 0)).xyz.toVar();
  const fall: N = clamp(vec2(n.x, n.y.negate()).div(max(n.z, 0.12)), -2.5, 2.5).mul(texel.div(deep)).toVar();
  const texels: N = vec2(1).div(mapSize).toVar();

  const near = float(0).toVar(), found = float(0).toVar();
  const size: N = ivec2(mapSize);
  // Written once and gone round, here and below: tap by tap it was a third of every lit program's text, and a Mac takes as much longer to build it.
  Loop(RING.length, ({ i }: { i: N }) => {
    const o: N = RINGS.element(i).toVar();
    const c: N = (clamp as N)(ivec2(at.add(o.mul(texels)).mul(mapSize)), ivec2(0), size.sub(int(1)));
    const d: N = (texture(depthTexture) as N).load(c).r;
    const gap: N = z.add(dotted(fall, o)).sub(d).mul(deep);
    const is = smoothstep(0.03, 0.09, gap);
    near.addAssign(max(gap, 0).mul(is));
    found.addAssign(is);
  });
  // Most of the land stands in the open with nothing over it: that is known here, for a third of the reads.
  const share = float(1).toVar();
  If(found.greaterThan(0), () => {
    const way = near.div(max(found, 0.001));
    const radius: N = clamp(way.mul(SPREAD).div(texel), TIGHT, WIDE).toVar();

    // Only a wide edge is turned from pixel to pixel, and only by the width of one tap: it hides the taps, not the edge.
    const turn: N = (interleavedGradientNoise as N)(screenCoordinate.xy).sub(0.5).mul(smoothstep(2.5, WIDE, radius)).mul(0.3).toVar();
    const c: N = cos(turn).mul(radius).toVar(), s: N = sin(turn).mul(radius).toVar();
    const lit = float(0).toVar();
    Loop(TAPS, ({ i }: { i: N }) => {
      const tap: N = DISK.element(i).toVar(), o: N = vec2(c.mul(tap.x).sub(s.mul(tap.y)), s.mul(tap.x).add(c.mul(tap.y))).toVar();
      lit.addAssign((texture(depthTexture, at.add(o.mul(texels))) as N).compare(z.add(dotted(fall, o))));
    });
    share.assign(lit.div(TAPS));
  });
  // The kernel's own ramp is straight; an edge reads as light when it eases in and out.
  return vec3(min(smoothstep(0.02, 0.98, share), 1)).x;
}) as N;

const dotted = (a: N, b: N): N => a.x.mul(b.x).add(a.y.mul(b.y));

/** Give a sun's shadow (or a cascade's) this edge, and a step off the surface to match its texel. */
export function softenSunShadow(shadow: THREE.DirectionalLightShadow) {
  (shadow as any).filterNode = sunShadowFilter;
  fitShadowBias(shadow);
}
export function fitShadowBias(shadow: THREE.DirectionalLightShadow) {
  const texel = (shadow.camera.right - shadow.camera.left) / shadow.mapSize.x;
  shadow.normalBias = 0.012 + texel * 0.9;
  shadow.bias = -(0.018 + texel * 0.35) / (shadow.camera.far - shadow.camera.near);
}
