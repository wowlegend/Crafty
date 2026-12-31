// fireflyLook.ts: a wood's fireflies on the card (world/fireflies.ts). One draw: each hangs and wanders about its own place, lights with the wave that runs through the
// wood, flashing as it goes and rising a little each time, and keeps dark where somebody has just run by.
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cos, cross, distance, dot, float, Fn, fract, length, max, mix, normalize, positionGeometry, sin, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec2, Vec3, Vec4 } from '../types/nodes.ts';
import { WAVE_M, WAVE_S, WAY } from '../world/fireflies.ts';

/** Seconds from one flash to the next while the wave is over them. */
const BEAT_S = 0.72;

export function makeFireflies(room: number) {
  const places = new THREE.InstancedBufferAttribute(new Float32Array(room * 4).fill(-1), 4);
  /** Seconds of the world's own clock; how bright they are. */
  const time = uniform(0), bright = uniform(0);
  /** Where the hero stands (x, z), how much they keep dark round them, and how much they come to them. */
  const hero = uniform(new THREE.Vector4());
  /** Where they fade away, metres from the hero. */
  const reach = uniform(60);
  const quad = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  for (const a of ['position', 'uv', 'normal']) g.setAttribute(a, quad.getAttribute(a));
  g.setAttribute('aFly', places);
  g.instanceCount = room;
  const m = new MeshBasicNodeMaterial({ name: 'fireflies of a wood', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), shine = varying(vec4(0), 'vFlyLight');
  m.positionNode = Fn(() => {
    const own = attribute('aFly', 'vec4') as unknown as Vec4, d = own.w, e = fract(d.mul(91.7)), f = fract(d.mul(517.3)), h = fract(d.mul(1931.1)), t = time as unknown as Float;
    // Most hang over the undergrowth; one in ten is up among the leaves.
    const hangs = mix(e.mul(2.4).add(0.9), e.mul(5).add(3.6), step(0.86, h));
    const about = vec3(sin(t.mul(f.mul(0.2).add(0.2)).add(d.mul(60))), sin(t.mul(0.5).add(e.mul(50))).mul(0.3), cos(t.mul(e.mul(0.2).add(0.17)).add(f.mul(70)))).mul(0.9);
    const at = own.xyz.add(vec3(0, hangs, 0)).add(about).toVar(), here = hero as unknown as Vec4, off: Float = distance(at.xz as unknown as Vec2, here.xy as unknown as Vec2).toVar();
    // Who stands still a while has them round them.
    at.xz.addAssign(here.xy.sub(at.xz).mul(here.w.mul(smoothstep(15, 4, off)).mul(smoothstep(1.4, 4, off)).mul(0.42)));
    const w = t.div(WAVE_S).sub(dot(own.xz as unknown as Vec2, vec2(...WAY)).div(WAVE_M)).add(f.sub(0.5).mul(0.05)), c = fract(w), wave = smoothstep(0, 0.07, c).mul(smoothstep(0.5, 0.26, c));
    const beat = fract(c.mul(WAVE_S / BEAT_S).add(e.mul(0.2))), flash = smoothstep(0, 0.14, beat).mul(smoothstep(0.85, 0.2, beat));
    // Between the waves a few go on by themselves.
    const stray = step(0.94, fract(d.mul(7121.3))).mul(max(sin(t.mul(f.mul(0.6).add(0.5)).add(d.mul(90))), 0).pow(4)).mul(0.7);
    const lit = max(wave.mul(mix(float(0.12), 1, flash)), stray).mul(float(1).sub(here.z.mul(smoothstep(12, 5, off)))).mul(smoothstep(reach, reach.mul(0.75), off)).mul(step(0, own.w));
    at.y.addAssign(beat.mul(beat).mul(wave).mul(0.3));
    const away = at.sub(cameraPosition).toVar(), far = length(away).toVar(), dir = away.div(max(far, 0.1)), right = normalize(cross(dir, vec3(0, 1, 0))), top = cross(right, dir);
    // Never finer than a point of the picture: what is too far to be so small is as much dimmer.
    const wide = mix(float(0.19), 0.31, f).mul(mix(float(0.5), 1, smoothstep(2, 9, far))), size = max(wide, far.mul(0.0095)).toVar(), dim = mix(float(1), wide.div(size), 0.5);
    const hue = mix(vec3(0.5, 1, 0.1), vec3(1, 0.86, 0.22), h.mul(0.75));
    shine.assign(vec4(hue.mul(lit).mul(dim).mul(smoothstep(0.7, 2.2, far)).mul(bright), 1));
    // The dark ones take no part of the picture at all.
    const seen = step(0.004, lit).mul(size);
    return at.add(right.mul(positionGeometry.x.mul(seen))).add(top.mul(positionGeometry.y.mul(seen)));
  })() as unknown as Vec3;
  // Its alpha is how far the picture takes this frame's points over the ones it has gathered (nodePostFx.tsx): all of them at its heart, and few in its glow, or the wood round it would turn to grain.
  const r = length(uv().sub(vec2(0.5, 0.5)).mul(2)), glow = smoothstep(1, 0, r).pow(3), heart = smoothstep(0.24, 0.06, r), taken = max(max(heart, glow.mul(0.16)), 0.002);
  m.colorNode = vec4(shine.xyz.mul(glow.mul(0.5)).add(mix(shine.xyz, vec3(dot(shine.xyz, vec3(0.4, 0.5, 0.1))), 0.16).mul(heart).mul(3.6)).div(taken), taken);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'fireflies-of-the-wood';
  return { mesh, places, time, bright, reach, hero: hero.value, dispose() { g.dispose(); quad.dispose(); m.dispose(); } };
}
