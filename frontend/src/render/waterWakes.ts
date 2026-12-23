import { NodeMaterial, QuadMesh, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { Fn, uniform, uniformArray, texture, uv, vec2, vec4, float, max, min, exp, dot, Loop, int, smoothstep, abs } from 'three/tsl';
import * as THREE from 'three';

// Rings and wakes where something wades: a small patch of real wave motion that follows the eye. Two half-float
// pictures of WAKE_SIZE texels are stepped at a fixed rate; red is the sheet's height, green its height a step ago, blue
// the foam left behind. Nothing is drawn while the water near the eye is still.

export const WAKE_SIZE = 256;
/** Metres a texel, so the patch is 51 m across. */
export const WAKE_STEP = 0.2;
export const WAKE_MAX = 12;
const TICK = 1 / 50;
/** Seconds the patch keeps moving after the last thing stirred it. */
const SETTLE = 7;

/** What moved in the water: where, how wide, how hard. */
export type Stir = [x: number, z: number, radius: number, strength: number];

/** One set of targets and the pass that steps them. */
export function createWakes() {
  const make = () => {
    const t = new RenderTarget(WAKE_SIZE, WAKE_SIZE, { type: THREE.HalfFloatType, depthBuffer: false });
    t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    t.texture.wrapS = t.texture.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  };
  let from = make(), to = make();
  const read = texture(from.texture);
  const u = {
    shift: uniform(new THREE.Vector2()), // how far the patch moved since the last step, in uv
    centre: uniform(new THREE.Vector2()),
    count: uniform(0, 'int'),
    stir: uniformArray<'vec4'>(Array.from({ length: WAKE_MAX }, () => new THREE.Vector4()), 'vec4'),
  };
  const px = 1 / WAKE_SIZE;
  const step = Fn(() => {
    const at = uv().add(u.shift).toVar();
    const c = read.sample(at).toVar();
    const l = read.sample(at.sub(vec2(px, 0))).r, r = read.sample(at.add(vec2(px, 0))).r;
    const d = read.sample(at.sub(vec2(0, px))).r, t = read.sample(at.add(vec2(0, px))).r;
    const h = c.r.add(c.r.sub(c.g).mul(0.985)).add(l.add(r).add(d).add(t).sub(c.r.mul(4)).mul(0.22)).mul(0.996).toVar();
    const foam = c.b.mul(0.985).toVar();
    const span = WAKE_SIZE * WAKE_STEP;
    const world = vec2(uv().x.sub(0.5), uv().y.sub(0.5)).mul(span).add(u.centre);
    Loop({ start: int(0), end: u.count, type: 'int', condition: '<' }, ({ i }) => {
      const s = u.stir.element(i);
      const q = world.sub(s.xy).toVar();
      const r2 = dot(q, q).div(s.z.mul(s.z)).toVar();
      h.subAssign(exp(r2.negate()).mul(s.w).mul(0.05));
      foam.assign(max(foam, float(1).sub(smoothstep(0.7, 1.7, r2)).mul(smoothstep(0.1, 0.6, r2)).mul(min(s.w, 1)).mul(0.75)));
    });
    // Quiet the rim, so nothing bounces off the patch's own edge.
    const e = max(abs(uv().x.sub(0.5)), abs(uv().y.sub(0.5)));
    const keep = float(1).sub(smoothstep(0.42, 0.495, e));
    return vec4(h.mul(keep), c.r.mul(keep), foam.mul(keep), 1);
  });
  const material = new NodeMaterial();
  // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
  material.fragmentNode = step();
  material.depthTest = material.depthWrite = false;
  material.name = 'water wakes';
  const quad = new QuadMesh(material);

  const shown = texture(from.texture);
  const on = uniform(0);
  const origin = uniform(new THREE.Vector2());
  let owed = 0, still = SETTLE, cx = NaN, cz = NaN;

  return {
    /** The patch as the water reads it: `on` 0 to 1, `origin` its corner in metres. */
    texture: shown, on, origin,
    /**
     * One frame: the first `n` of `stirs` moved in the water. Returns whether it drew.
     */
    advance(renderer: WebGPURenderer, delta: number, x: number, z: number, stirs: readonly Stir[], n: number) {
      if (n > 0) still = 0; else still += delta;
      if (still >= SETTLE) { on.value = 0; owed = 0; cx = NaN; return false; }
      owed = Math.min(owed + delta, TICK * 3);
      const steps = Math.floor(owed / TICK);
      if (steps === 0) return false;
      owed -= steps * TICK;
      const nx = Math.round(x / WAKE_STEP) * WAKE_STEP, nz = Math.round(z / WAKE_STEP) * WAKE_STEP;
      const fresh = !(Math.abs(nx - cx) < 20 && Math.abs(nz - cz) < 20);
      const target = renderer.getRenderTarget(), mrt = renderer.getMRT();
      renderer.setMRT(null);
      for (let s = 0; s < steps; s++) {
        // A patch that jumped starts from still water: a shift past the edge reads the quieted rim.
        u.shift.value.set(fresh && s === 0 ? 2 : s === 0 ? (nx - cx) / (WAKE_SIZE * WAKE_STEP) : 0, s === 0 && !fresh ? (nz - cz) / (WAKE_SIZE * WAKE_STEP) : 0);
        u.centre.value.set(nx, nz);
        u.count.value = n;
        for (let i = 0; i < n; i++) (u.stir.array as THREE.Vector4[])[i].set(stirs[i][0], stirs[i][1], stirs[i][2], stirs[i][3]);
        read.value = from.texture;
        renderer.setRenderTarget(to);
        quad.render(renderer);
        const t = from; from = to; to = t;
      }
      renderer.setRenderTarget(target);
      renderer.setMRT(mrt);
      cx = nx; cz = nz;
      shown.value = from.texture;
      origin.value.set(cx - (WAKE_SIZE * WAKE_STEP) / 2, cz - (WAKE_SIZE * WAKE_STEP) / 2);
      on.value = Math.min(1, (SETTLE - still) / 2);
      return true;
    },
    dispose() { from.dispose(); to.dispose(); material.dispose(); },
  };
}
