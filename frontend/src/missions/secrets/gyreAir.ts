// gyreAir.ts: the air of a storm that walks (GyreView.tsx) as one body of dust. A ray goes through it in a few steps and gathers what whirls there: a dense wall about a
// still eye, torn by the billows the clouds are made of (render/cloudFieldNode.ts) as they are wound round and up, lit from the sun's side and dark in its folds. It was
// two veils once, and stood in the sky like a cup.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, RendererUtils, type Node, type WebGPURenderer } from 'three/webgpu';
import { Break, Fn, If, Loop, atan, cameraFar, cameraNear, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, cos, dot, exp, float, fract, length, max, mix, normalize, perspectiveDepthToViewZ, positionGeometry, pow, screenCoordinate, screenUV, sin, smoothstep, sqrt, step, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { depthBehind } from '../../render/behindNodes.ts';
import { billowNode } from '../../render/cloudFieldNode.ts';
import { throughAirNode } from '../../render/heightFogNode.ts';
import type { Float, Vec3 } from '../../types/nodes.ts';
import { HIGH, WALL, type Gyre } from './gyreWay.ts';

const TAU = Math.PI * 2;
/** How far out of its own shape the hull stands that the rays are asked for on, and steps along each at a phone's quality and above. */
const HULL = 1.9, FOOT_M = 22, STEPS = { few: 16, many: 30 } as const;

/** Its dust, thin and thick. */
export const DUST = { sand: ['#DDB07C', '#7C4A32'], snow: ['#DCE6F4', '#6F8CC0'] } as const;

/** It leans and bends as it goes, its head behind its foot. */
export const spine = (h: Float, t: Float) => vec3(sin(h.mul(2.6).sub(t.mul(0.31))).mul(h).mul(15), 0, cos(h.mul(2.1).sub(t.mul(0.27))).mul(h).mul(15)) as unknown as Vec3;
/** gyreWay.ts widens, for the card. */
export const widensNode = (h: Float) => { const x = h.mul(1.6).min(1); return float(1).sub(sin(x.mul(Math.PI)).mul(0.28).mul(h.oneMinus())).add(pow(h, 1.7).mul(1.5)) as Float; };

export function gyreAir(kind: Gyre['kind'], u: { [k in 'mid' | 'sun']: unknown } & { [k in 't' | 'jig' | 'dark' | 'show' | 'key' | 'sky']: unknown }, colour: (hex: string) => Vec3) {
  const dark = u.dark as Float, jig = u.jig as Float, mid = u.mid as Vec3, t = u.t as Float, show = u.show as Float, key = u.key as Vec3, sky = u.sky as Vec3, sun = u.sun as Vec3;
  // By the moon dust has no colour of its own: left gold, the night's grade takes it for an autumn tree (render/toneCurve.ts).
  const night = (c: Vec3) => mix(c, vec3(0.9, 0.96, 1.06).mul(dot(c, vec3(0.3, 0.6, 0.1))), dark.mul(0.8)) as unknown as Vec3, pale = night(colour(DUST[kind][0])), deep = night(colour(DUST[kind][1])), tall = show.mul(0.6).add(0.4).mul(HIGH);
  const spin = t.mul(0.115);
  /** The great heaps in its wall, at a share of a turn and of its height, and `r` metres out. */
  const heaps = (turn: Float, h: Float, r: Float) => billowNode(vec3(turn.mul(2).add(h.mul(1.92)).sub(spin.mul(2)), h.mul(1.5).sub(t.mul(0.021)), r.mul(0.011))).x as Float;
  /** How far its wall stands out where they do. */
  const swells = (heap: Float, h: Float) => heap.sub(0.5).mul(h.mul(0.4).add(1)) as Float;
  // It is walked at half the picture's width and height, which costs a quarter, and dust shows none of that: `lay` puts what was gathered over the picture.
  const half = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }), gathered = texture(half.texture, screenUV);
  const make = (inside: boolean) => {
    const m = Object.assign(new MeshBasicNodeMaterial({ name: 'gyre air', transparent: true, depthWrite: false, depthTest: false, side: inside ? THREE.FrontSide : THREE.BackSide }), { fog: false });
    const steps = uniform(STEPS.many, 'int');
    const round = positionGeometry.x.mul(TAU), gh = positionGeometry.y.pow(1.9) as unknown as Float; // closer rings at its foot, which flares
    // Its last ring and its first are drawn in, for whoever looks up or down in it.
    const at = mid.add(spine(gh, t)).add(vec3(cos(round), 0, sin(round)).mul(widensNode(gh).mul(WALL * HULL).add(exp(gh.mul(-26)).mul(FOOT_M)).mul(step(gh, 0.999)).mul(step(0.001, gh)))).add(vec3(0, gh.mul(tall).sub(6).sub(step(gh, 0.001).mul(60)), 0)), world = varying(at) as unknown as Vec3;
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)));
    m.colorNode = Fn(() => {
      const eye = cameraPosition as unknown as Vec3, way = normalize(world.sub(eye)).toVar(), hit = length(world.sub(eye)).toVar();
      // Through the hull at its widest, seen from the side: what a step is worth goes by how far there is to go, and the last of it is mostly clear.
      const flat = max(length(way.xz), 0.08), from = (inside ? float(0) : hit).toVar();
      const toMid = mid.xz.sub(eye.xz), along = dot(toMid, way.xz).div(flat.mul(flat)), far = max(along.add(float(WALL * 3).div(flat)), from.add(WALL * 2)).toVar();
      const long = max(far.sub(from), 0).min(inside ? 150 : 190), least = float(steps).lessThan(STEPS.many).select(float(4.6), float(2.7)), stride = least.toVar();
      // Each point begins a little farther on than the next, or the steps would show as rings: the picture's own steadying rubs that out.
      const noise = fract(fract(dot(screenCoordinate.xy.floor().add(jig.mul(5.588)), vec2(0.06711056, 0.00583715))).mul(52.9829189));
      const s = from.add(least.mul(noise)).toVar(), clear = float(1).toVar(), lit = vec3(0).toVar();
      Loop({ start: 0, end: steps, type: 'int', condition: '<' }, () => {
        If(s.greaterThan(from.add(long)), () => { Break(); });
        stride.assign(least.mul(2.5));
        const p = eye.add(way.mul(s)), h = p.y.sub(mid.y).add(6).div(tall).toVar();
        If(h.greaterThan(-0.02).and(h.lessThan(1.02)), () => {
          const hc = h.clamp(0, 1), off = p.xz.sub(mid.xz).sub(spine(hc, t).xz).toVar(), r = length(off).toVar();
          const foot = exp(hc.mul(-24)), wide = widensNode(hc).mul(WALL).add(foot.mul(FOOT_M * 0.55)).toVar(), q = r.div(wide).toVar();
          // Where there is none it goes on as far as there is none, and where there is it looks closely.
          stride.assign(max(least, max(q.sub(1.62), float(0.26).sub(q)).mul(wide).mul(0.8)));
          If(q.lessThan(1.7), () => {
            // Wound round and up: near the eye it turns faster.
            const turn = atan(off.y, off.x).div(TAU), climb = hc.mul(2.4), big = heaps(turn, hc, r).toVar();
            const fine = billowNode(vec3(turn.mul(6).add(climb.mul(2.6)).sub(spin.mul(7)), hc.mul(5).sub(t.mul(0.06)), r.mul(0.03).add(0.4)));
            // Two arms of it wind up the outside.
            const arm = sin(turn.mul(2).add(climb.mul(1.35)).sub(spin.mul(3)).mul(TAU)).mul(0.09);
            const heap = big.mul(0.6).add(fine.x.mul(0.28)).add(fine.y.mul(0.12)).add(arm).toVar();
            // Its wall swells out where the dust is heaped and is torn in between, more so toward the head, which goes out in rags.
            const at = q.sub(swells(heap, hc)).toVar();
            const there = smoothstep(1.17, 0.93, at).mul(smoothstep(0.28, 0.66, q)).mul(smoothstep(mix(float(0.2), float(0.5), smoothstep(0.4, 1, hc)), mix(float(0.34), float(0.66), smoothstep(0.4, 1, hc)), heap)).mul(smoothstep(1, 0.7, hc)).toVar();
            If(there.greaterThan(0.01), () => {
              const thick = float(1).sub(exp(there.mul(stride).mul(kind === 'sand' ? -0.17 : -0.14)));
              const n = vec3(off.x.div(max(r, 1)), 0.12, off.y.div(max(r, 1))), side = dot(n, sun).mul(0.5).add(0.5);
              // What stands between it and the sun, a few steps out of the wall: the heap behind another lies in its shade, and the rim lets the sun through.
              const up = p.add(sun.mul(7)), h2 = up.y.sub(mid.y).add(6).div(tall).clamp(0, 1), o2 = up.xz.sub(mid.xz).sub(spine(h2, t).xz), r2 = length(o2);
              const over = swells(heaps(atan(o2.y, o2.x).div(TAU) as Float, h2 as Float, r2 as Float).mul(0.6).add(0.2) as Float, h2 as Float);
              const shade = smoothstep(1.3, 0.8, r2.div(widensNode(h2).mul(WALL).add(foot.mul(FOOT_M * 0.55))).sub(over));
              const crease = smoothstep(0.34, 0.66, fine.x.mul(0.6).add(fine.y.mul(0.4))), rim = smoothstep(0.7, 1.15, q);
              const day = exp(shade.mul(-1.9)).mul(1.05).add(0.05).mul(mix(float(0.22), float(1), smoothstep(0.12, 0.75, side))).mul(mix(float(0.42), float(1.15), crease)).add(pow(max(dot(way, sun), 0), 6).mul(rim).mul(0.9));
              const fold = crease.mul(mix(float(0.7), float(1), smoothstep(0.4, 0.65, heap)));
              const dust = mix(deep, pale, fold.mul(0.7).add(side.mul(0.3)));
              lit.addAssign(dust.mul(sky.mul(mix(float(0.34), float(0.95), fold)).add(key.mul(day).mul(0.78))).mul(thick).mul(clear));
              clear.mulAssign(float(1).sub(thick));
            });
          });
        });
        If(clear.lessThan(0.025), () => { Break(); });
        s.addAssign(stride);
      });
      // The last of it is none at all, or the moon, forty times as bright as the sky, stands in the middle of the dust.
      const much = float(1).sub(max(clear.sub(0.025), 0).div(0.975)), one = lit.div(max(float(1).sub(clear), 0.001));
      return vec4(throughAirNode(one as unknown as Vec3, eye.add(way.mul(from.add(long.mul(0.3)))) as unknown as Vec3, eye), much.mul(show.min(1)));
    })() as unknown as Node<'vec4'>;
    const lay = Object.assign(new MeshBasicNodeMaterial({ name: 'gyre laid', transparent: true, depthWrite: false, depthTest: !inside, side: m.side, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }), { fog: false });
    lay.vertexNode = m.vertexNode;
    // From within, what stands before the wall is not to be buried in it: the hero in the still eye, and the ground there.
    lay.colorNode = (inside ? Fn(() => {
      const eye = cameraPosition as unknown as Vec3, way = normalize(world.sub(eye)).toVar(), ahead = cameraWorldMatrix.mul(vec4(0, 0, -1, 0)).xyz;
      const there = perspectiveDepthToViewZ(depthBehind(screenUV).r, cameraNear, cameraFar).negate().div(max(dot(way, ahead), 0.05));
      const h = eye.y.sub(mid.y).add(6).div(tall).clamp(0, 1), off = eye.xz.sub(mid.xz).sub(spine(h as Float, t).xz), r = widensNode(h as Float).mul(WALL * 0.45), flat = max(dot(way.xz, way.xz), 0.01), b = dot(off, way.xz).div(flat);
      const wall = max(sqrt(max(b.mul(b).sub(dot(off, off).sub(r.mul(r)).div(flat)), 0)).sub(b), 0);
      return gathered.mul(smoothstep(wall, wall.add(26), there));
    })() : gathered) as unknown as Node<'vec4'>;
    const body = new THREE.Mesh(undefined, m), size = new THREE.Vector2();
    body.frustumCulled = false; body.name = 'gyre walked';
    let state: ReturnType<typeof RendererUtils.resetRendererState> | undefined;
    /** Before `lay` is drawn on `shape`: the walk through it, as the eye of this picture sees it. */
    const walk = (renderer: WebGPURenderer, shape: THREE.BufferGeometry, camera: THREE.Camera) => {
      const to = renderer.getRenderTarget();
      if (to) size.set(to.width, to.height); else renderer.getDrawingBufferSize(size);
      body.geometry = shape;
      state = RendererUtils.resetRendererState(renderer, state as never);
      half.setSize(Math.max(1, Math.ceil(size.x / 2)), Math.max(1, Math.ceil(size.y / 2)));
      renderer.setRenderTarget(half); renderer.setClearColor(0x000000, 0);
      renderer.render(body as unknown as THREE.Scene, camera);
      RendererUtils.restoreRendererState(renderer, state as never);
    };
    return { m, lay, steps, walk };
  };
  const outside = make(false), inside = make(true);
  return { outside, inside, STEPS, dispose() { for (const x of [outside, inside]) { x.m.dispose(); x.lay.dispose(); } half.dispose(); } };
}
