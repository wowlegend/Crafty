// The edge of the sun's shadow, for the WebGPU renderer: sharp where a thing touches the ground and softer the farther
// the shade has come, as the sun's own width makes it. Every surface of the game asks this at every point, so four neighbours
// (the square of four that a card always shades together) go to the map for one another: each looks in a few places of its own and
// tells the others what it found. That is a third of the looks, for an edge laid by more of them than one point could pay for. The
// places are the same ones in every square, so a still edge is a smooth line in one frame and does not crawl as the view moves.
import { Fn, If, float, int, ivec2, vec2, vec4, max, min, abs, clamp, mix, select, texture, reference, normalViewGeometry, positionView, cameraViewMatrix, interleavedGradientNoise, screenCoordinate, cos, sin, smoothstep, wgslFn } from 'three/tsl';
import * as THREE from 'three';

/* eslint-disable @typescript-eslint/no-explicit-any -- three's TSL types do not cover a shadow filter's arguments */
type N = any;

/** How fast the edge widens with the way the shade has come: the sun's half width, five times over life, as a painter softens it. */
const SPREAD = 0.05;
/** The kernel's radius in texels, at the caster and at its widest. */
export const TIGHT = 1.15;
export const WIDE = 8;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** `n` places over a disk of `radius`, each as far from the others as it can be. */
const places = (n: number, radius: number, first = 0.5) => Array.from({ length: n }, (_, i) => [Math.sqrt((i + first) / n) * Math.cos(i * GOLDEN) * radius, Math.sqrt((i + first) / n) * Math.sin(i * GOLDEN) * radius]);
/** Where the four of a square look between them: for the edge, for what throws the shade, and for leaves and tufts, whose own shapes are smaller
 *  than a shadow's edge: a near step or two, no search. */
const EDGE = places(16, 1), SEARCH = places(8, WIDE * 0.85, 0.1), LEAF = places(8, 1.9);

const right = wgslFn('fn squareAcross( v: vec4<f32>, to: f32 ) -> vec4<f32> { return v + to * dpdxFine( v ); }');
const below = wgslFn('fn squareDown( v: vec4<f32>, to: f32 ) -> vec4<f32> { return v + to * dpdyFine( v ); }');
/** This point's place in its square, 0 or 1 each way. */
const corner = () => screenCoordinate.xy.floor().mod(2).toVar() as N;
/** `v` as this point has it and as the three others of its square have it. */
const ofTheFour = (v: N, at: N): N[] => {
  const x = (right as N)({ v, to: at.x.mul(-2).add(1) }).toVar(), down = (u: N) => (below as N)({ v: u, to: at.y.mul(-2).add(1) }).toVar();
  return [v, x, down(v), down(x)];
};
/** This point's share of `all`, two places in each vec4. */
const mine = (all: number[][], at: N): N[] => {
  const each = all.length / 4, own = (k: number) => Array.from({ length: each }, (_, i) => all[k + i * 4]!);
  return Array.from({ length: each / 2 }, (_, i) => {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => vec4(...([...own(k)[i * 2]!, ...own(k)[i * 2 + 1]!] as [number, number, number, number])));
    return mix(mix(a!, b!, at.x), mix(c!, d!, at.x), at.y).toVar();
  });
};

export const sunShadowFilter = Fn(({ depthTexture, shadowCoord, shadow }: { depthTexture: THREE.DepthTexture; shadowCoord: N; shadow: THREE.DirectionalLightShadow }, builder: N) => {
  // Before the map is made: 16 bits over the sun's 400 m step by 6 mm, well inside fitShadowBias, for half of what 32 weigh.
  depthTexture.type = THREE.UnsignedShortType;
  const mapSize: N = reference('mapSize', 'vec2', shadow), texels: N = vec2(1).div(mapSize).toVar();
  const at: N = shadowCoord.xy.toVar(), z: N = shadowCoord.z.toVar(), square = corner();
  if (builder.material?.userData.leafy) {
    const lit = float(0).toVar();
    for (const two of mine(LEAF, square)) for (const o of [two.xy, two.zw]) lit.addAssign((texture(depthTexture, at.add(o.mul(texels))) as N).compare(z));
    // The four lie on one leaf, or on the plane it goes on in.
    return ofTheFour(vec4(lit.div(2)), square).reduce((a: N, b: N) => a.add(b)).x.div(4).clamp(0, 1);
  }
  const width: N = (reference('camera.right', 'float', shadow) as N).sub(reference('camera.left', 'float', shadow));
  const deep: N = (reference('camera.far', 'float', shadow) as N).sub(reference('camera.near', 'float', shadow)).toVar();
  const texel: N = width.div(mapSize.x).toVar();
  // How the surface itself falls away from the light across the map, so that a wide kernel on a slope or a long flat wall
  // measures against the wall's own plane and never finds the wall shading itself. The shape's facing, never the relief
  // on it: a plane laid by a ridge of bark or a grain of soil dips under the surface, and each such pixel went dark.
  const facing: N = (normalViewGeometry as N).transformNormalByInverseViewMatrix(cameraViewMatrix);
  const n: N = (reference('camera.matrixWorldInverse', 'mat4', shadow) as N).mul(vec4(facing, 0)).xyz.toVar();
  const fall: N = clamp(vec2(n.x, n.y.negate()).div(max(n.z, 0.12)), -2.5, 2.5).mul(texel.div(deep)).toVar();

  const near = float(0).toVar(), found = float(0).toVar(), size: N = ivec2(mapSize);
  for (const two of mine(SEARCH, square)) for (const o of [two.xy, two.zw]) {
    const c: N = (clamp as N)(ivec2(at.add(o.mul(texels)).mul(mapSize)), ivec2(0), size.sub(int(1)));
    const gap: N = z.add(dotted(fall, o)).sub((texture(depthTexture) as N).load(c).r).mul(deep);
    const is = smoothstep(0.03, 0.09, gap);
    near.addAssign(max(gap, 0).mul(is));
    found.addAssign(is);
  }
  // Only a neighbour on the same thing as this point, or close by it, speaks for it: never the hill behind a blade of grass.
  const depth: N = positionView.z.toVar(), apart: N = abs(depth).mul(0.03).add(0.1), seen = ofTheFour(vec4(near, found, depth, 0), square);
  const with_: N[] = seen.map((v, i) => (i ? abs(v.z.sub(depth)).lessThan(apart).toVar() : null));
  const told = (all: N[]) => all.map((v, i) => (i ? select(with_[i], v, vec4(0)) : v)).reduce((a: N, b: N) => a.add(b));
  const all: N = told(seen).toVar();
  // Most of the land stands in the open with nothing over it: that is known here, for a third of the reads.
  const lit = float(1).toVar();
  If(all.y.greaterThan(0), () => {
    const radius: N = clamp(all.x.div(max(all.y, 0.001)).mul(SPREAD).div(texel), TIGHT, WIDE).toVar();
    // Only a wide edge is turned from square to square, and only by the width of one tap: it hides the taps, not the edge.
    const turn: N = (interleavedGradientNoise as N)(screenCoordinate.xy.mul(0.5).floor()).sub(0.5).mul(smoothstep(2.5, WIDE, radius)).mul(0.3).toVar();
    const c: N = cos(turn).mul(radius).toVar(), s: N = sin(turn).mul(radius).toVar(), sum = float(0).toVar();
    for (const two of mine(EDGE, square)) for (const p of [two.xy, two.zw]) {
      const o: N = vec2(c.mul(p.x).sub(s.mul(p.y)), s.mul(p.x).add(c.mul(p.y)));
      sum.addAssign((texture(depthTexture, at.add(o.mul(texels))) as N).compare(z.add(dotted(fall, o))));
    }
    lit.assign(sum.div(4));
  });
  const shared: N = told(ofTheFour(vec4(lit, 1, 0, 0), square)).toVar();
  // The kernel's own ramp is straight; an edge reads as light when it eases in and out.
  return min(smoothstep(0.02, 0.98, shared.x.div(max(shared.y, 1))), 1);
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
