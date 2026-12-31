import {
  Fn, If, Loop, uniform, texture, vec2, vec3, vec4, float, floor, fract, mix, max, min, dot, smoothstep,
  uv, normalize, select, abs, length, distance, cameraPosition,
} from 'three/tsl';
import * as THREE from 'three';
import { NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import type { Float, PerChannel, Vec2, Vec3 } from '../types/nodes.ts';
import { buildAhead } from './buildAhead.ts';
import { onGraphicsBack } from './graphicsBack.ts';
import { lawLook } from './lawLook.ts';
import { webOnLand } from './seaOver.ts';
import { CLOUD_BASE, FIELD_PERIOD, cloudLive } from './cloudShape.ts';

// The field of clouds: where they stand and how tall (a tiling map of heaped blobs), and the billows that roughen them (a
// tiling volume of rounded Worley cells packed into one 2D atlas). Both are drawn once on the GPU. The cloud map
// (cloudMapNode.ts) marches them for the sky, and `cloudShadowNode` reads the same two for the shadows on the land, so a
// shadow lies under the cloud that casts it.

/** The floored remainder of whole numbers: WGSL's own keeps the sign of a negative one, which would break the repeat at its edge. The half is for Apple's
 *  cards: there 17 over 17 can come to a hair under 1, and the high clouds ended in a straight line across the sky where their picture repeats. */
const wrap = ((v: Vec3, b: Vec3) => v.sub(floor(v.add(0.5).div(b)).mul(b))) as unknown as PerChannel;
const hash33 = Fn(([p]: [Vec3]) => {
  const a = fract(p.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  a.addAssign(dot(a, a.yxz.add(33.33)));
  return fract(a.xxy.add(a.yxx).mul(a.zyx));
});

// ---- the billows ----
const N = 64; // slices, and texels a side
const TILE = N + 2; // one texel of the neighbouring repeat each side, for the bilinear read
const ACROSS = 8;
const SIZE = TILE * ACROSS;

/** 1 at a cell's heart, falling as a dome to the creases between cells; `f` cells a side, tiling. */
const domes = Fn(([p, f]: [Vec3, Float]) => {
  const q = p.mul(f);
  const i = floor(q);
  const w = q.sub(i);
  const best = float(1).toVar();
  Loop(27, ({ i: n }) => {
    const o = vec3(float(n.mod(3)), float(n.div(3).mod(3)), float(n.div(9))).sub(1);
    const h = hash33(wrap(i.add(o), f).add(f.mul(7.3)));
    const d = o.add(h).sub(w);
    best.assign(min(best, dot(d, d)));
  });
  return float(1).sub(best);
});

const billowAt = (p: Vec3) => vec2(
  domes(p, float(4)).mul(0.58).add(domes(p, float(8)).mul(0.28)).add(domes(p, float(16)).mul(0.14)),
  domes(p, float(12)).mul(0.6).add(domes(p, float(24)).mul(0.4)),
);

const drawBillows = Fn(() => {
  const px = floor(uv().mul(SIZE));
  const tile = floor(px.div(TILE));
  const z = tile.y.mul(ACROSS).add(tile.x);
  const xy = px.sub(tile.mul(TILE)).sub(0.5).div(N);
  const a = billowAt(vec3(xy, z.div(N)).add(1));
  const b = billowAt(vec3(xy, z.add(1).div(N)).add(1));
  return vec4(a.x, b.x, a.y, b.y);
});

// ---- where the clouds stand ----
const FIELD_SIZE = 512;

/** The tallest blob over `p` among those of a grid of `f` cells: a dome `height` tall, negative outside its foot. */
const blobs = Fn(([p, f, seed, reach, lo, hi, keep]: [Vec2, Float, Float, Float, Float, Float, Float]) => {
  const q = p.mul(f);
  const i = floor(q);
  const w = q.sub(i);
  const best = float(-1).toVar();
  Loop(25, ({ i: n }) => {
    const o = vec2(float(n.mod(5)), float(n.div(5))).sub(2);
    const cell = wrap(i.add(o), f);
    const h = hash33(vec3(cell, seed));
    const g = hash33(vec3(cell, seed.add(17)));
    // Clouds gather: a slow swell over the field thins one stretch of sky and crowds another.
    const c = cell.add(0.5).div(f).mul(6.28318);
    const crowd = c.x.add(c.y.mul(2)).sin().add(c.x.mul(2).sub(c.y).cos()).mul(0.17);
    const r = reach.mul(mix(float(0.55), float(1.25), g.x));
    const tall = mix(lo, hi, g.x.mul(g.y).add(g.x.mul(0.35)).min(1));
    const d = length(o.add(h.xy).sub(w)).div(r);
    const v = tall.mul(float(1).sub(d.mul(d)));
    best.assign(select(g.z.add(crowd).greaterThan(keep), max(best, v), best));
  });
  return best;
});

/** Smooth value noise, `f` cells across and down, tiling. */
const soft = Fn(([p, f]: [Vec2, Vec2]) => {
  const q = p.mul(f);
  const i = floor(q);
  const w = q.sub(i);
  const e = w.mul(w).mul(w).mul(w.mul(w.mul(6).sub(15)).add(10));
  const at = (x: number, y: number) => hash33(vec3(wrap(i.add(vec2(x, y)), f), f.x.mul(3.7).add(f.y))).x;
  return mix(mix(at(0, 0), at(1, 0), e.x), mix(at(0, 1), at(1, 1), e.x), e.y);
});

const drawField = Fn(() => {
  const p = uv();
  const big = blobs(p, float(7), float(3), float(0.62), float(0.42), float(1), float(0.6));
  const mid = blobs(p, float(15), float(11), float(0.66), float(0.18), float(0.62), float(0.56));
  const small = blobs(p, float(34), float(29), float(0.6), float(0.08), float(0.26), float(0.62));
  // Neighbouring blobs swell into one heap where they meet.
  const smax = (a: Float, b: Float, k: Float) => { const h = max(k.sub(abs(a.sub(b))), 0).div(k); return max(a, b).add(h.mul(h).mul(k).mul(0.25)); };
  const s = smax(smax(big, mid, float(0.22)), small, float(0.12));

  // Mares' tails, kept in the last channel: soft noise combed along streams that wander a little, brushed out by
  // averaging it down each stream, so it falls into silk instead of grain.
  const stream = vec2(p).toVar();
  const silk = float(0).toVar();
  Loop(14, ({ i: n }) => {
    const bend = soft(p, vec2(4, 5)).sub(0.5);
    stream.addAssign(vec2(0.0085, bend.mul(0.03)));
    const w = float(n).mul(-0.13).exp();
    silk.addAssign(soft(stream, vec2(9, 17)).mul(0.5).add(soft(stream, vec2(17, 41)).mul(0.3)).add(soft(stream, vec2(37, 97)).mul(0.2)).mul(w));
  });
  silk.divAssign(6.6);
  const tuft = soft(p, vec2(5, 7)).mul(0.6).add(soft(p, vec2(11, 13)).mul(0.4));
  const wisp = smoothstep(0.38, 0.78, silk).mul(smoothstep(0.36, 0.74, tuft));
  return vec4(s, big, soft(p, vec2(2, 3)).mul(0.6).add(soft(p, vec2(5, 4)).mul(0.4)), wisp);
});

function once(size: number, type: THREE.TextureDataType, make: () => Node) {
  const target = new THREE.RenderTarget(size, size, {
    type, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false,
  });
  target.texture.colorSpace = THREE.NoColorSpace;
  target.texture.name = 'drawn once'; // tests/_support/noPicture.js draws it by this name
  let drawn = false, building = false, quad: QuadMesh | null = null;
  onGraphicsBack(() => { drawn = building = false; quad = null; });
  return {
    target,
    /** Whether it is drawn. The first time it is asked for it has its program built, unless it is wanted `now`. */
    draw(renderer: WebGPURenderer, now: boolean) {
      if (drawn) return true;
      if (building && !now) return false;
      if (!quad) {
        const material = new NodeMaterial();
        material.name = 'sky heaps';
        // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
        material.fragmentNode = make();
        quad = new QuadMesh(material);
      }
      const mine = quad, paint = () => {
        const was = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        mine.render(renderer);
        renderer.setRenderTarget(was);
      };
      const finish = () => { if (quad !== mine || drawn) return; drawn = true; paint(); (mine.material as NodeMaterial).dispose(); quad = null; };
      if (now) { finish(); return true; }
      building = true;
      void buildAhead(renderer, paint).then(finish);
      return false;
    },
  };
}
const billows = once(SIZE, THREE.UnsignedByteType, drawBillows);
const field = once(FIELD_SIZE, THREE.HalfFloatType, drawField);

/** Has both drawn, once, and says whether they are. Outside any other render. */
export function drawCloudField(renderer: WebGPURenderer, now = false) {
  const heaps = billows.draw(renderer, now), wide = field.draw(renderer, now);
  return heaps && wide;
}

const live = (key: keyof typeof cloudLive) => uniform(0).onRenderUpdate(() => cloudLive[key]);
const cloudCover = live('cover');
const cloudDeck = live('deck');
const cloudShadeOn = live('shade');
const cloudGap = live('gap');
const drift = uniform(new THREE.Vector2()).onRenderUpdate((_, self) => { self.value.set(cloudLive.x, cloudLive.z); });

/** The billows at `p` (in repeats): x the big heaps, y the fine cauliflower. One texture read. */
export function billowNode(p: Vec3) {
  const q = fract(p);
  const z = q.z.mul(N);
  const z0 = floor(z);
  const tile = vec2(wrap(z0, float(ACROSS)), floor(z0.add(0.5).div(ACROSS)));
  const at = tile.mul(TILE).add(1).add(q.xy.mul(N)).div(SIZE);
  const t = texture(billows.target.texture, at).level(0);
  return mix(t.xz, t.yw, z.sub(z0));
}

/** The field at a drifted world (x, z): x the height of the heap there over the bases (0 to 1, negative in clear sky),
 *  y the big blobs alone, z a slow swell (0 to 1), w the combed silk of the high cloud. One texture read. */
export const fieldNode = (xz: Vec2) => texture(field.target.texture, xz.div(FIELD_PERIOD)).level(0);

/** How much smaller a cloud is kept as it comes over the player. A giant right overhead is no cloud to see but a grey ceiling with no edge, over half of what
 *  one looks at, and by night it hides every star: so they stand off, towering all round, and the sky above stays open. */
export const nearThinNode = (dist: Float) => float(1).sub(smoothstep(1200, 4800, dist)).mul(0.6);
/** Its shadow still passes over the land. */
const thinShade = (dist: Float) => float(1).sub(smoothstep(1100, 5200, dist)).mul(0.13);

/**
 * The share of the sun's light that reaches `worldPos` through the clouds, 1 in clear air. Two texture reads. It fades
 * out as the sun nears the horizon, where the ray would leave the land's own patch of sky.
 */
export const cloudShadowNode = Fn(([worldPos, sunDir, strength]: [Vec3, Vec3, Float]) => {
  const sun = normalize(sunDir);
  const up = max(sun.y, 0.08);
  const at = worldPos.xz.add(sun.xz.mul(float(CLOUD_BASE + 180).sub(worldPos.y).div(up))).sub(drift);
  const f = fieldNode(at).toVar();
  const s = f.x.add(cloudCover).sub(thinShade(distance(at.add(drift), cameraPosition.xz)).mul(float(1).sub(cloudDeck)));
  const b = billowNode(vec3(at.div(2048), 0.3)).x;
  const heap = smoothstep(0.06, 0.34, s.add(b.sub(0.62).mul(0.7)));
  // Where a storm's deck is thin a patch of sun goes over the land.
  const veil = max(heap, cloudDeck.mul(0.8)).mul(float(1).sub(cloudGap.mul(smoothstep(0.42, 0.3, f.z))));
  const lit = float(1).sub(veil.mul(min(strength.add(cloudGap.mul(0.3)), 1)).mul(cloudShadeOn).mul(smoothstep(0.1, 0.36, sun.y))).toVar();
  // Where the sea stands over the land (law.ts) its waves gather the light into a web that runs over everything.
  If(lawLook.deep.greaterThan(0.01), () => { lit.assign(webOnLand(worldPos, sun, up)); });
  return lit;
});
