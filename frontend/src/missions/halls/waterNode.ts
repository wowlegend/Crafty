// waterNode.ts — the still water of a hall for three's WebGPURenderer: clear where you look down into it, a mirror of the room's
// pale stone and bright windows where you look along it, and never quite still. Only the WebGPU path imports it.
import { DoubleSide } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { Fn, cameraPosition, clamp, cos, dot, float, length, max, mix, normalize, positionLocal, positionWorld, pow, reflect, sin, smoothstep, time, transformDirection, modelWorldMatrixInverse, vec2, vec3, vec4 } from 'three/tsl';

/** How the face leans at a place: six long ripples, none in step with another. */
const lean = Fn(([p, t]: [Node<'vec2'>, Node<'float'>]) => {
  const s = vec2(0).toVar();
  const waves = [[0.9, 1.3, 1.1, 0.05], [-1.7, 0.8, 1.5, 0.04], [2.4, -2.1, 1.9, 0.034], [-3.3, -2.9, 2.4, 0.026], [5.1, 3.7, 3.1, 0.02], [-6.3, 5.9, 3.9, 0.014]] as const;
  for (const [x, z, speed, high] of waves) s.addAssign(normalize(vec2(x, z)).mul(cos(dot(p, vec2(x, z)).add(t.mul(speed)).add(sin(p.x.mul(0.7).add(p.y.mul(0.5))).mul(0.8))).mul(high)));
  return s;
});

export function hallWater() {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
  m.name = 'hall water';
  const drawn = Fn(() => {
    const at = positionLocal.xz, s = lean(at, time).toVar();
    const away = normalize(positionWorld.sub(cameraPosition)).toVar(), look = transformDirection(away, modelWorldMatrixInverse).toVar(), under = smoothstep(-0.001, 0.001, look.y);
    const n = normalize(vec3(s.x.negate(), 1, s.y.negate())).toVar(), up = mix(n, n.negate(), under).toVar();
    const facing = clamp(dot(look, up).negate(), 0, 1), glance = pow(facing.oneMinus(), 4).mul(0.94).add(0.06).toVar();
    // What it mirrors: stone that pales toward the vault, and a window in each slanted wall.
    const r = reflect(look, up).toVar(), flat = r.xz.div(max(length(r.xz), 1e-3)).toVar(), high = r.y.abs();
    const pane = pow(max(flat.x.abs(), 0).mul(flat.y.abs()).mul(2), 14).mul(smoothstep(0.1, 0.3, high)).mul(smoothstep(0.75, 0.45, high));
    const room = mix(vec3(0.2, 0.3, 0.27), vec3(0.62, 0.52, 0.36), smoothstep(0, 0.5, high)).add(vec3(1.5, 1.35, 0.95).mul(pane));
    const body = mix(vec3(0.015, 0.2, 0.24), vec3(0.05, 0.5, 0.47), pow(facing, 1.5)), spark = pow(clamp(dot(r, normalize(vec3(0.35, 0.9, 0.2))), 0, 1), 220).mul(1.4);
    const color = mix(body, room, glance).add(spark);
    return vec4(color, clamp(mix(float(0.5), 0.96, glance).add(spark), 0, 1));
  })();
  m.colorNode = drawn.rgb;
  m.opacityNode = drawn.a;
  return m;
}
