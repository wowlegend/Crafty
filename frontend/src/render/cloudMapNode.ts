import {
  Fn, If, Loop, Break, uniform, texture, vec2, vec3, vec4, float, floor, fract, mix, max, min, sqrt, clamp, smoothstep, uv, exp,
  log, sin, cos, atan, pow, normalize, length, dot,
} from 'three/tsl';
import * as THREE from 'three';
import { NodeMaterial, QuadMesh, type Node, type TextureNode, type WebGPURenderer } from 'three/webgpu';
import type { Tier } from './tierGovernor.ts';
import type { Float, Vec2, Vec3 } from '../types/nodes.ts';
import { CLOUD_BASE, CLOUD_THICK, SKY_RADIUS, FIELD_PERIOD, cloudLive } from './cloudShape.ts';
import { buildAhead } from './buildAhead.ts';
import { onGraphicsBack } from './graphicsBack.ts';
import { standIn } from './standIn.ts';
import { WIND_DIR } from './wind.ts';
import { billowNode, fieldNode, nearThinNode, drawCloudField } from './cloudFieldNode.ts';

// THE SKY'S CLOUDS, marched into a picture of the whole sky (all round, horizon to zenith) a few columns a frame, and read
// back by the dome with a few texture reads a pixel. A finished picture is slid by the wind and by the player's own
// movement until the next one is ready, and the two cross-fade, so the clouds move every frame though each part of the
// sky is only marched every second or so.
//
// The picture holds light, not colour: x the sun's light that reaches the cloud, y the sky's, z how much air lies in front
// of it, w how much of the sky it covers (the first three are weighed by w). The dome colours it, so the hour can turn
// without marching anything again.

const TAU = 6.2831853;
const LOW = 0.05; // the picture starts this far under the horizon, radians
const HIGH = Math.PI / 2;
const CROWD = 0.72; // below 1 gives the horizon more rows than the zenith

/** How each tier marches: the picture's size, the most steps a ray takes, and the frames a whole picture is spread over. */
interface CloudTier { size: readonly [width: number, height: number]; steps: number; frames: number }
const CLOUD_TIERS: Readonly<Record<Tier, CloudTier>> = {
  high: { size: [3072, 576], steps: 80, frames: 96 },
  med: { size: [1792, 352], steps: 56, frames: 96 },
  low: { size: [1024, 224], steps: 32, frames: 128 },
};

/** The fewest frames a picture wanted at once is spread over. */
const HURRY = 12;
/** The columns marched at once: as many as the card is done with inside SOON, and none while it is still at the last ones.
 *  A whole picture holds a laptop's card for seconds, and the system takes a card held that long from the page, the world
 *  with it (kIOGPUCommandBufferCallbackErrorTimeout, seen on an M1). */
const FEWEST = 32, MOST = 256, FIRST = 48, SOON = 33;

/** Metres along a ray of slope `dy` from height `from` to the curved shell at height `to`. */
const shellAt = (dy: Float, from: Float, to: number | Float) => {
  const slope = dy.mul(SKY_RADIUS);
  // `float` takes either; its types ask for one at a time.
  return sqrt(max(slope.mul(slope).add(float(to as Float).sub(from).mul(2 * SKY_RADIUS)), 0)).sub(slope);
};

const dirToUv = (d: Vec3) => {
  const el = atan(d.y, length(d.xz));
  return vec2(atan(d.z, d.x).div(TAU).add(0.5), pow(clamp(el.add(LOW).div(HIGH + LOW), 0, 1), CROWD));
};
const uvToDir = (p: Vec2) => {
  const az = p.x.sub(0.5).mul(TAU);
  const el = pow(p.y, 1 / CROWD).mul(HIGH + LOW).sub(LOW);
  return vec3(cos(az).mul(cos(el)), sin(el), sin(az).mul(cos(el)));
};

/** How far off a storm's deck ends, metres. */
const ENDS = 4300;

/** The weather a picture is drawn with. */
type Weathered = 'cover' | 'deck' | 'anvil' | 'rain' | 'cirrus' | 'boss' | 'spin' | 'gap';
/** The sky as the driver resolved it (render/skyDriver.ts). */
export interface CloudState extends Record<Weathered, number> { eye: THREE.Vector3; sun: THREE.Vector3; lair: THREE.Vector2; /** The level way to where a storm's deck ends (stormBreak.ts), `gap` how much. */ way: THREE.Vector2 }
/** What a picture was drawn with. */
interface Picture { target: THREE.RenderTarget; shot: ReturnType<typeof makeShot> }
const makeShot = () => ({
  eye: new THREE.Vector3(), drift: new THREE.Vector2(), boil: 0, sun: new THREE.Vector3(0, 1, 0), cover: 0, deck: 0,
  anvil: 0, rain: 0, cirrus: 0.5, boss: 0, spin: 0, gap: 0,
});

function marchMaterial(steps: number) {
  const u = {
    eye: uniform(new THREE.Vector3()), drift: uniform(new THREE.Vector2()), boil: uniform(0), sun: uniform(new THREE.Vector3(0, 1, 0)),
    cover: uniform(0), deck: uniform(0), anvil: uniform(0), rain: uniform(0), cirrus: uniform(0.5), boss: uniform(0), spin: uniform(0),
    lair: uniform(new THREE.Vector2()), gap: uniform(0), way: uniform(new THREE.Vector2(1, 0)),
  };

  /** The cloud's edge at a point: above 0 inside it. `h` is the height over the bases in towers. x the edge with its
   *  billows, y the heap's own height there, z the billows. */
  const edge = Fn(([at, h, alt, dist]: [Vec2, Float, Float, Float]) => {
    const p = at.sub(u.drift).toVar();
    const lift = float(0).toVar();
    const f = fieldNode(p);
    // Where a storm ends: past it the deck is gone, and only towers stand in the light.
    const along = dot(at.sub(u.eye.xz), u.way).add(f.z.sub(0.5).mul(2600)).add(f.y.mul(500)).toVar();
    const past = u.gap.mul(smoothstep(ENDS - 900, ENDS + 700, along)).toVar();
    const deck = u.deck.mul(float(1).sub(past)).toVar();
    const s = f.x.add(u.cover.sub(past.mul(0.62))).sub(nearThinNode(dist).mul(float(1).sub(u.deck))).toVar();
    // A closed deck fills the gaps with a low rolling layer.
    const fold = f.z.sub(0.5).toVar(); // its floor heaves in long slow rolls, thin here and heavy there
    s.assign(mix(s, max(s, f.y.mul(0.12).add(fold.mul(0.55)).add(0.22)), deck));
    lift.assign(deck.mul(fold.mul(0.3)));
    // Its lip hangs lower than the rest, rolled along the whole of the edge.
    const lip = along.sub(ENDS - 900).div(1000);
    lift.addAssign(u.gap.mul(exp(lip.mul(lip).negate())).mul(0.12));
    // A thunderhead's crown spreads into an anvil where it meets the ceiling.
    const crown = smoothstep(0.74, 0.86, h).mul(float(1).sub(smoothstep(0.98, 1.08, h)));
    s.assign(mix(s, max(s, f.y.mul(1.6).add(0.95)), u.anvil.mul(crown).mul(smoothstep(-0.25, 0, f.y.sub(0.1)))));
    If(u.boss.greaterThan(0.001), () => {
      // The boss's sky: one great wheel of cloud turning over the lair, its floor sagging toward the eye.
      const rel = at.sub(u.lair);
      const r = max(length(rel), 1);
      const turn = log(r.div(300)).mul(1.25).add(u.spin);
      const c = cos(turn);
      const n = sin(turn);
      const wound = vec2(rel.x.mul(c).sub(rel.y.mul(n)), rel.x.mul(n).add(rel.y.mul(c)));
      p.assign(mix(p, wound, u.boss));
      const arms = cos(atan(wound.y, wound.x).mul(3)).mul(0.5).add(0.5);
      const w = arms.mul(0.42).add(0.34).sub(float(1).sub(smoothstep(70, 330, r)).mul(1.4)).sub(smoothstep(6500, 11000, r).mul(1.2));
      s.assign(mix(s, w, u.boss));
      lift.addAssign(u.boss.mul(exp(r.div(1100).mul(r.div(1100)).negate())).mul(0.22));
    });
    const hh = h.add(lift);
    const rough = s.sub(hh).toVar();
    const n = vec2(0.6, 0.6).toVar();
    If(rough.greaterThan(-0.42), () => {
      const v = vec3(p.x, p.y, alt.sub(u.boil)).toVar();
      n.assign(billowNode(v.div(2048)));
      // The giants on the horizon are built of bigger heaps, and lose the detail too small to draw there.
      const giant = smoothstep(7000, 12000, dist).toVar();
      // Close by, a third and finer billow keeps the edges crisp.
      If(dist.lessThan(4200), () => {
        const crisp = billowNode(v.div(512));
        n.addAssign(vec2(0, crisp.x.sub(0.62).mul(0.55).add(crisp.y.sub(0.62).mul(0.25)).mul(float(1).sub(smoothstep(2200, 4200, dist)))));
      });
      If(giant.greaterThan(0), () => { n.assign(mix(n, billowNode(v.div(4096)), giant)); });
      const grow = clamp(s.mul(1.2).add(0.3), 0.3, 1);
      // Creases cut deep; heaps swell out by less, or a tower's top breaks into floating shreds.
      const heave = n.x.sub(0.64);
      rough.addAssign(min(heave.mul(0.9), heave.mul(0.58)).add(n.y.sub(0.66).mul(0.28)).mul(grow));
      rough.assign(min(rough, hh.add(n.x.sub(0.6).mul(mix(float(0.08), float(0.14), max(deck, u.boss)).add(u.gap.mul(deck).mul(0.16)))).mul(4)));
    });
    return vec4(rough, s, n);
  }).setLayout({
    name: 'cloudEdge', type: 'vec4',
    inputs: [{ name: 'at', type: 'vec2' }, { name: 'h', type: 'float' }, { name: 'alt', type: 'float' }, { name: 'dist', type: 'float' }],
  });

  const march = Fn(() => {
    const at = uv();
    const d = uvToDir(at).toVar();
    const eyeY = u.eye.y;
    const reach = (s: Float) => mix(float(1), float(2.3), smoothstep(5000, 15000, s)); // giants stand on the horizon
    const s0 = shellAt(d.y, eyeY, u.gap.mul(-260).add(CLOUD_BASE - 60)).toVar();
    const s1 = shellAt(d.y, eyeY, float(CLOUD_THICK).mul(1.12).mul(reach(shellAt(d.y, eyeY, CLOUD_BASE + CLOUD_THICK))).add(CLOUD_BASE)).toVar();
    const jitter = fract(sin(dot(floor(at.mul(4096)), vec2(12.9898, 78.233))).mul(43758.5453));
    const s = s0.add(jitter.mul(30)).toVar();
    const lit = vec3(0).toVar();
    const clear = float(1).toVar();
    // Under a storm's deck it comes in from where the deck ends, level, along its underside.
    const sunUp = normalize(mix(normalize(vec3(u.sun.x, max(u.sun.y, 0.06), u.sun.z)), vec3(u.way.x, -0.14, u.way.y), u.gap)).toVar();
    // How far toward the sun each light sample stands.
    const shadeAt = (p: Vec3, h: Float, alt: Float, tall: Float, far: Float, len: Float) => {
      const q = p.add(sunUp.mul(far));
      return clamp(edge(q.xz, h.add(sunUp.y.mul(far).div(tall)), alt.add(sunUp.y.mul(far)), s).x.mul(9), 0, 1).mul(len);
    };
    Loop(steps, () => {
      If(s.greaterThan(s1).or(clear.lessThan(0.02)), () => { Break(); });
      const p = u.eye.add(d.mul(s)).toVar();
      const alt = p.y.add(s.mul(s).div(2 * SKY_RADIUS)).toVar();
      const tall = reach(s).mul(CLOUD_THICK).toVar();
      const h = alt.sub(CLOUD_BASE).div(tall).toVar();
      const e = edge(p.xz, h, alt, s).toVar();
      const texel = s.mul(0.0035);
      If(e.x.lessThanEqual(0), () => {
        s.addAssign(max(e.x.negate().mul(tall).mul(0.34), texel.add(16)));
      }).Else(() => {
        const len = texel.add(18);
        const thick = clamp(e.x.mul(34), 0, 1);
        const a = float(1).sub(exp(thick.mul(len).mul(-0.024)));
        const q = p.add(sunUp.mul(70));
        const near = edge(q.xz, h.add(sunUp.y.mul(70).div(tall)), alt.add(sunUp.y.mul(70)), s).x;
        const depth = clamp(near.mul(9), 0, 1).mul(90)
          .add(shadeAt(p, h, alt, tall, float(190), float(170)))
          .add(shadeAt(p, h, alt, tall, float(430), float(300)))
          .add(shadeAt(p, h, alt, tall, float(900), float(520)));
        // Light goes round inside a cloud, so its far side is never black; a face turned to the sun is brightest.
        const through = exp(depth.mul(-0.0085)).mul(0.78).add(exp(depth.mul(-0.0016)).mul(0.22));
        const face = smoothstep(-0.16, 0.16, e.x.sub(near));
        const inside = float(ENDS).sub(dot(p.xz.sub(u.eye.xz), u.way)).max(0);
        // With the sun behind the eye nothing on a heap shades anything one sees, and it was one white cut-out: less of the day gets into the clefts between its billows.
        const cleft = mix(float(0.32), float(1), smoothstep(0.42, 0.78, e.z));
        const sunLit = through.mul(mix(float(0.5), float(1), face)).mul(cleft).mul(mix(float(1), exp(inside.div(-3000)), u.gap));
        const up = clamp(h.div(max(e.y, 0.18)), 0, 1);
        const crease = mix(float(0.76), float(1.05), smoothstep(0.42, 0.8, e.z));
        // Under a deck the light comes down through it: pale where it is thin, dark under its heavy folds.
        const under = mix(float(1.3), mix(float(0.5), float(0.3), max(u.anvil, u.boss)), smoothstep(0.04, 0.55, e.y)).mul(mix(mix(float(0.86), float(0.55), u.boss), float(1.12), smoothstep(0.45, 0.8, e.z)));
        // A heap's flat floor: the day comes through its thin rim, its heart hangs dark, and the folds between show.
        const floorLit = mix(float(1), float(0.4), smoothstep(0.02, 0.5, e.y)).mul(mix(float(0.66), float(1.2), smoothstep(0.44, 0.78, e.z)));
        const skyLit = mix(mix(floorLit, crease, up), under, max(u.deck, u.boss));
        const air = float(1).sub(exp(s.div(-24000)));
        lit.addAssign(vec3(sunLit, skyLit, air).mul(a).mul(clear));
        clear.mulAssign(float(1).sub(a));
        s.addAssign(len);
      });
    });

    // Rain hanging under a far cloud, slanting down to the land, in front of what stands behind it.
    If(u.rain.greaterThan(0.01).and(d.y.lessThan(0.2)), () => {
      const sr = shellAt(d.y, eyeY, 420);
      const g = u.eye.xz.add(d.xz.mul(sr)).sub(u.drift);
      const f = fieldNode(g);
      const wet = smoothstep(0.05, 0.5, max(f.x.add(u.cover), f.z.sub(0.45).mul(2.4)));
      const streak = fieldNode(vec2(at.x.mul(FIELD_PERIOD * 5).add(d.y.mul(9000)), d.y.mul(2600))).z;
      const a = clamp(u.rain.mul(wet).mul(smoothstep(0.3, 0.7, streak).mul(0.75).add(0.25)), 0, 0.9)
        .mul(float(1).sub(smoothstep(0.07, 0.2, d.y))).mul(smoothstep(1200, 3600, sr));
      const veil = float(1).sub(exp(sr.div(-16000)));
      lit.assign(lit.mul(float(1).sub(a)).add(vec3(0.02, 0.42, veil.mul(0.5)).mul(a)));
      clear.mulAssign(float(1).sub(a));
    });

    // Mares' tails, far above: combed out along the wind, thin enough to see the sky through.
    If(u.cirrus.greaterThan(0.01).and(clear.greaterThan(0.03)), () => {
      const sc = shellAt(d.y, eyeY, 7200);
      const g = u.eye.xz.add(d.xz.mul(sc)).sub(u.drift.mul(2));
      const along = dot(g, vec2(...WIND_DIR));
      const across = dot(g, vec2(-WIND_DIR[1], WIND_DIR[0]));
      const wisp = fieldNode(vec2(along.mul(0.85), across.mul(1.1))).w;
      const where = smoothstep(0.35, 0.75, fieldNode(vec2(across.mul(0.31).add(4000), along.mul(0.23))).z.add(u.cirrus.mul(0.36)));
      const a = where.mul(wisp).mul(0.6).mul(smoothstep(0.02, 0.2, d.y)).mul(clear);
      lit.addAssign(vec3(0.95, 1, float(1).sub(exp(sc.div(-60000)))).mul(a));
      clear.subAssign(a);
    });
    return vec4(lit, float(1).sub(clear));
  });

  const material = new NodeMaterial();
  material.name = 'sky clouds'; // scripts/assets/first-programs.mjs asks for it early
  // oxlint-disable-next-line crafty/never -- a full-screen pass into its own target, not a surface of the world
  material.fragmentNode = march();
  material.depthTest = false;
  material.depthWrite = false;
  return { material, u };
}

const nearest = (v: number) => v - Math.round(v / FIELD_PERIOD) * FIELD_PERIOD;

/** The pictures, the march that draws them, and the node the dome reads them with. One of each for the page. */
export class CloudMap {
  // What a tier brings: null until setTier has been called.
  tier: CloudTier | null = null;
  material: NodeMaterial | null = null;
  quad: QuadMesh | null = null;
  u: ReturnType<typeof marchMaterial>['u'] | null = null;
  pictures: Picture[] = [];
  retired: Picture[] = []; // the last tier's, shown until this one's first is ready, so a tier step never empties the sky

  next = 2; // the picture being drawn
  old: Picture | null = null; // the two finished ones it is shown from
  new: Picture | null = null;
  hurry = false;
  column = 0;
  slice = FIRST;
  marching = false;
  built = false; // the march's program is asked for
  building = false; // and is not there yet
  round = 0; // the card's late answers count for the march they were about: another tier or another card begins a new one
  fresh = true;
  blanks = [standIn([0, 0, 0, 0], THREE.RepeatWrapping), standIn([0, 0, 0, 0], THREE.RepeatWrapping)] as const;
  older = texture(this.blanks[0]);
  newer = texture(this.blanks[1]);
  fade = uniform(1);
  from = 0; // what the fade starts from: above 0 when a step of quality began the next picture anew, half-way over
  /** How much of the clouds is seen, 0 to 1: the first picture of them may come after the land's, and then they gather. */
  rise = uniform(0);
  slideOld = uniform(new THREE.Vector3());
  slideNew = uniform(new THREE.Vector3());
  eyeY = uniform(60);
  sizeOld = uniform(new THREE.Vector2(1, 1));
  sizeNew = uniform(new THREE.Vector2(1, 1));
  constructor() {
    onGraphicsBack(() => {
      this.fresh = true;
      this.begin();
      this.old = this.new = null; // what they showed went with the card
      [this.older.value, this.newer.value] = this.blanks;
    });
  }

  private begin() { this.round += 1; this.marching = this.built = this.building = false; }

  setTier(name: Tier) {
    const t = CLOUD_TIERS[name] ?? CLOUD_TIERS.med;
    if (this.tier === t) return;
    this.material?.dispose();
    for (const p of this.retired) if (p !== this.old && p !== this.new) p.target.dispose();
    this.retired = [...this.retired.filter((p) => p === this.old || p === this.new), ...this.pictures];
    this.tier = t;
    this.pictures = [0, 1, 2].map(() => {
      const target = new THREE.RenderTarget(t.size[0], t.size[1], { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
      target.texture.colorSpace = THREE.NoColorSpace;
      target.scissorTest = true;
      return { target, shot: makeShot() };
    });
    const { material, u } = marchMaterial(t.steps);
    this.material = material;
    this.u = u;
    this.quad = new QuadMesh(material);
    this.begin();
    this.next = 2;
    this.fresh = true;
    this.column = 0;
    this.from = this.fade.value;
  }

  /** What the next picture is drawn with: the world as it stands now. */
  open(state: CloudState) {
    const { u } = this;
    if (!u) return;
    const { shot } = this.pictures[this.next];
    shot.eye.copy(state.eye);
    shot.sun.copy(state.sun);
    shot.drift.set(cloudLive.x, cloudLive.z);
    shot.boil = cloudLive.boil;
    for (const k of ['cover', 'deck', 'anvil', 'rain', 'cirrus', 'boss', 'spin', 'gap'] as const) shot[k] = state[k];
    for (const k of ['boil', 'cover', 'deck', 'anvil', 'rain', 'cirrus', 'boss', 'spin', 'gap'] as const) u[k].value = shot[k];
    u.eye.value.copy(shot.eye);
    u.sun.value.copy(shot.sun);
    u.drift.value.copy(shot.drift);
    u.lair.value.copy(state.lair);
    u.way.value.copy(state.way);
  }

  private paint(renderer: WebGPURenderer, from: number, to: number) {
    const { tier, quad } = this;
    if (!tier || !quad) return;
    const { target } = this.pictures[this.next];
    target.scissor.set(from, 0, to - from, tier.size[1]);
    const was = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(was);
    renderer.autoClear = autoClear;
  }

  march(renderer: WebGPURenderer, from: number, to: number) {
    this.paint(renderer, from, to);
    const { queue } = (renderer.backend as { device?: GPUDevice }).device ?? {};
    if (!queue) return;
    this.marching = true;
    const since = performance.now(), { round } = this;
    queue.onSubmittedWorkDone().then(() => {
      if (this.round !== round) return;
      this.marching = false;
      const fits = this.slice * Math.min(1.5, Math.max(0.5, SOON / (performance.now() - since)));
      this.slice = Math.round(Math.min(MOST, Math.max(FEWEST, fits)));
    }, () => {}); // a lost card answers nothing, and has nothing left to draw
  }

  /**
   * One frame. `state` is the sky as the driver resolved it. `jump` says it has changed at once (the hour was set, not
   * passed; the player was carried off): a new picture is then drawn in a few frames and takes over whole. `now` draws it
   * all in this one.
   */
  update(renderer: WebGPURenderer, state: CloudState, jump = false, now = false) {
    if (!drawCloudField(renderer, now) || !this.tier) return;
    const [width] = this.tier.size;
    if (!this.built && !now) {
      this.built = this.building = true;
      const { round } = this;
      void buildAhead(renderer, () => this.paint(renderer, 0, 1)).then(() => { if (this.round === round) this.building = false; });
    }
    if ((this.marching || this.building) && !now) { if (jump) this.fresh = this.hurry = true; this.show(state); return; }
    if (this.fresh || jump) { this.hurry ||= jump || !this.new; this.column = 0; this.fresh = false; }
    if (this.column === 0) this.open(state);
    const to = now ? width : Math.min(width, this.column + Math.min(this.slice, Math.ceil(width / (this.hurry ? HURRY : this.tier.frames))));
    this.march(renderer, this.column, to);
    this.column = to;
    if (to === width) {
      const done = this.pictures[this.next];
      this.old = this.hurry ? done : this.new;
      this.new = done;
      this.next = this.pictures.findIndex((p) => p !== this.old && p !== this.new);
      this.hurry = false;
      this.column = this.from = 0;
      for (const p of this.retired) if (p !== this.old) p.target.dispose();
      this.retired = this.retired.filter((p) => p === this.old);
    }
    this.show(state);
  }

  /** The dome reads the two finished pictures as the world has moved since. */
  show(state: CloudState) {
    if (!this.tier) return;
    const [width] = this.tier.size;
    if (this.new === null || this.old === null) return; // the first picture is not finished: no clouds yet
    this.older.value = this.old.target.texture;
    this.newer.value = this.new.target.texture;
    this.sizeOld.value.set(this.old.target.width, this.old.target.height);
    this.sizeNew.value.set(this.new.target.width, this.new.target.height);
    this.fade.value = this.hurry ? 1 : this.from + (1 - this.from) * (this.column / width);
    this.eyeY.value = state.eye.y;
    const b = this.blown;
    b.set(b.x + nearest(cloudLive.x - b.z), b.y + nearest(cloudLive.z - b.w), cloudLive.x, cloudLive.z);
    this.over.value.set(state.eye.x - 2 * b.x, state.eye.z - 2 * b.y);
    for (const [{ shot: s }, slide] of [[this.old, this.slideOld], [this.new, this.slideNew]] as const) {
      slide.value.set(
        state.eye.x - s.eye.x - nearest(cloudLive.x - s.drift.x), state.eye.y - s.eye.y, state.eye.z - s.eye.z - nearest(cloudLive.z - s.drift.y),
      );
    }
  }

  /** Where the threads of the high clouds are read: over the eye, less twice the wind's way, which the march's mares' tails go by too. */
  over = uniform(new THREE.Vector2());
  private blown = new THREE.Vector4(); // the wind's way so far, never folded back at the field's end, and where it was last read

  /** What of a high thin cloud is there along `dir`, about 1: the picture has its fewest texels a degree right overhead, and a wisp there was a smear. The
   *  field's own silk, read again far finer, combs it into threads. */
  threads(dir: Vec3, cover: Float) {
    const by = vec2(...WIND_DIR), g = this.over.add(dir.xz.mul(float(7200).div(max(dir.y, 0.2)))), q = vec2(dot(g, by), dot(g, vec2(by.y.negate(), by.x)));
    const coarse = fieldNode(q.mul(vec2(3, 3.7))).w, fine = fieldNode(q.mul(vec2(8, 11.3)).add(3100)).w;
    const combed = coarse.mul(1.15).add(fine.mul(0.75)).add(0.42), high = smoothstep(0.2, 0.55, dir.y).mul(smoothstep(0.92, 0.6, cover));
    return mix(float(1), min(combed, float(1).div(max(cover, 0.05))), high);
  }

  /** The clouds along a view direction. */
  node(dir: Vec3) {
    const reach = dir.mul(shellAt(max(dir.y, -0.02), this.eyeY, CLOUD_BASE + 420));
    const a = smoothRead(this.older, this.sizeOld, dirToUv(normalize(reach.add(this.slideOld))));
    const b = smoothRead(this.newer, this.sizeNew, dirToUv(normalize(reach.add(this.slideNew))));
    return mix(a, b, this.fade).mul(this.rise).toVar();
  }
}

/**
 * A picture read as a smooth surface (a cubic B-spline, in four reads). One texel is several of the screen's pixels, and
 * read plainly a cloud's edge climbs the sky in steps. The curve is soft, so where the cover goes from none to full within
 * a texel or two, a heap's edge and not a wisp's, it is cut again along its middle: sharp, and still a curve.
 */
function smoothRead(picture: TextureNode, size: Node<'vec2'>, at: Vec2) {
  const p = at.mul(size).sub(0.5).toVar();
  const cell = floor(p).toVar();
  const f = p.sub(cell).toVar();
  const f2 = f.mul(f), f3 = f2.mul(f);
  const one = float(1).sub(f);
  const w0 = one.mul(one).mul(one).div(6);
  const w1 = f3.mul(0.5).sub(f2).add(2 / 3);
  const w3 = f3.div(6);
  const right = float(1).sub(w0).sub(w1).toVar();
  const lo = cell.sub(0.5).add(w1.div(w0.add(w1))).div(size).toVar();
  const hi = cell.add(1.5).add(w3.div(right)).div(size).toVar();
  const read = (x: Float, y: Float) => picture.sample(vec2(x, y)).level(0).toVar();
  const a = read(lo.x, lo.y), b = read(hi.x, lo.y), c = read(lo.x, hi.y), d = read(hi.x, hi.y);
  const all = mix(mix(a, b, right.x), mix(c, d, right.x), right.y).toVar();
  const most = max(max(a.w, b.w), max(c.w, d.w)).toVar(), least = min(min(a.w, b.w), min(c.w, d.w)).toVar();
  // Never below what stands on the edge's thinner side, so a wisp behind a heap is still there right up to it.
  const cut = max(smoothstep(0.24, 0.76, all.w), least);
  return all.mul(mix(float(1), cut.div(max(all.w, 0.001)), smoothstep(0.08, 0.4, most.sub(least))));
}

export const cloudMap = new CloudMap();
