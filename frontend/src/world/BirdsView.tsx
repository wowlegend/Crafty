import { useEffect, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playWings } from '../audio/wings.ts';
import { cycleFraction } from '../game/dayPhase.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';
import { worldDelta } from '../game/worldClock.ts';
import { flockMaterial, lightBirds, skyBird, skyFlockMaterial } from '../render/birdLook.ts';
import { nearBird } from '../render/birdShape.ts';
import { skyWeather } from '../render/skyWeather.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { shown } from '../utils/turns.ts';
import { AWAY, CELL, DOVES, dusk, FLAGS, FLIES, flockIn, FLOCKS, IN_FLOCK, KINDS, scares, SEEN, type Flock } from './birds.ts';
import { inTheDark } from './caves/eyeLight.ts';
import { BIOMES } from './biomeTable.ts';
import { getClimateSeed, surfaceBlockAt } from './climate.ts';

/** How many birds the great flock of dusk has, by how strong the card is, and how many sail in circles by day. */
const SKY = { low: 520, med: 900, high: 1500 } as const, SAILS = 7;
/** Birds that never take wing are told so by a moment that never comes. */
const NEVER = 1e8;
/** Whoever goes by this much higher or lower scares none, metres: in a cave under them, on the sky whale over them. */
const OVER = 8;
const SAND = BIOMES.desert.surfaceBlock;
const biomeAt = (x: number, z: number) => { const { biome, isWater, surfaceBlock } = surfaceBlockAt(Math.floor(x), Math.floor(z)); return { biome, isWater, sand: surfaceBlock === SAND }; };
const colour = new THREE.Color(), tone = (hex: string) => { colour.set(hex); return [colour.r, colour.g, colour.b] as const; };

interface Seat { flock: Flock | null; went: number; /** The ground it feeds on. */ y: number }

const _view = new THREE.Matrix4(), _frustum = new THREE.Frustum(), _round = new THREE.Sphere(), _at = new THREE.Vector3();

export function makeBirds() {
  const body = nearBird(), many = skyBird(), flock = flockMaterial(), sky = skyFlockMaterial(), all = FLOCKS * IN_FLOCK;
  const lists = Object.fromEntries((['home', 'off', 'look', 'tip'] as const).map((name) => {
    const list = new THREE.InstancedBufferAttribute(new Float32Array(all * 4), 4);
    body.setAttribute(name, list);
    return [name, list];
  })) as Record<'home' | 'off' | 'look' | 'tip', THREE.InstancedBufferAttribute>;
  body.instanceCount = all;
  const random = makeSeededRandom('sky birds'), homes = new Float32Array((SAILS + SKY.high) * 4);
  for (let i = 0; i < SAILS + SKY.high; i++) {
    // Even through the ball, and thicker toward its middle.
    const r = Math.cbrt(random()) ** 1.7, a = random() * Math.PI * 2, y = random() * 2 - 1, w = Math.sqrt(1 - y * y);
    homes.set([Math.cos(a) * w * r, y * r, Math.sin(a) * w * r, random() * 0.999 + (i < SAILS ? 1 : 0)], i * 4);
  }
  many.setAttribute('home', new THREE.InstancedBufferAttribute(homes, 4));
  const group = new THREE.Group(), near = new THREE.Mesh(body, flock.material), far = new THREE.Mesh(many, sky.material);
  near.name = 'birds'; far.name = 'sky-birds'; group.name = 'birds';
  for (const m of [near, far]) { m.frustumCulled = false; group.add(m); }
  const seats: Seat[] = Array.from({ length: FLOCKS }, () => ({ flock: null, went: NEVER, y: 0 })), gone = new Map<string, number>();
  let time = 0, looks = 0, wx = 0, wz = 0, seed: unknown, gather = 0, square = '', white = false;
  /** Where the great flock swirls, and where those that sail do: over the land about the player, asked for when they come to another part of it. */
  const swirl = new THREE.Vector3(), round = new THREE.Vector3();
  const over = (p: { x: number; z: number }) => {
    const key = `${String(seed)} ${Math.round(p.x / 150)} ${Math.round(p.z / 150)} ${Math.round(p.x / 220)} ${Math.round(p.z / 220)}`;
    if (key === square) return;
    square = key;
    swirl.set(Math.round(p.x / 150) * 150 - 52, 0, Math.round(p.z / 150) * 150 - 78); round.set(Math.round(p.x / 220) * 220 + 58, 0, Math.round(p.z / 220) * 220 - 70);
    const under = surfaceBlockAt(round.x, round.z);
    white = under.isWater || (under.surfaceBlock === SAND && under.biome !== 'desert' && under.biome !== 'mesa'); // gulls, by the sea
    swirl.y = Math.max(surfaceBlockAt(swirl.x, swirl.z).groundY, 30) + 50; round.y = Math.max(under.groundY, 30) + (white ? 22 : 44);
  };

  const empty = (i: number) => { seats[i] = { flock: null, went: NEVER, y: 0 }; for (let b = 0; b < IN_FLOCK; b++) lists.look.setW(i * IN_FLOCK + b, 0); lists.look.needsUpdate = true; };
  /** The flock of a square sits down, each bird on the ground where it is; not while that ground is not there yet. */
  const settle = (i: number, f: Flock, ground: (x: number, z: number) => number | null | undefined) => {
    const kind = KINDS[f.kind], draw = makeSeededRandom(`${f.key} ${Math.floor(time)}`), middle = ground(f.x, f.z);
    if (middle == null || !Number.isFinite(middle)) return;
    const back = tone(kind.back), tip = tone(kind.tip), turn = draw() < 0.5 ? -1 : 1;
    for (let b = 0; b < IN_FLOCK; b++) {
      const at = i * IN_FLOCK + b, r = Math.sqrt(draw()) * kind.round, a = draw() * Math.PI * 2, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r, y = ground(x, z), light = 0.82 + draw() * 0.3;
      const sits = b < kind.count && y != null && Number.isFinite(y) && Math.abs(y - middle) < 1.6 && !biomeAt(x, z).isWater;
      lists.home.setXYZW(at, x, (sits ? y : middle) + (f === DOVES ? FLAGS : 0), z, draw() * 0.999);
      lists.off.setXYZW(at, NEVER, 0, 1, 0);
      lists.look.setXYZW(at, back[0] * light, back[1] * light, back[2] * light, sits ? kind.span * (0.9 + draw() * 0.2) : 0);
      lists.tip.setXYZW(at, tip[0], tip[1], tip[2], turn);
    }
    for (const list of Object.values(lists)) list.needsUpdate = true;
    seats[i] = { flock: f, went: NEVER, y: middle };
  };
  /** All of them go up, those nearest to who scared them first, and away from there. */
  const scare = (i: number, x: number, z: number) => {
    const f = seats[i]!.flock!, high = f.kind === 'egret' || f.kind === 'gull' ? 13 : 17;
    seats[i]!.went = time; gone.set(f.key, time);
    for (let b = 0; b < IN_FLOCK; b++) {
      const at = i * IN_FLOCK + b, dx = lists.home.getX(at) - x, dz = lists.home.getZ(at) - z, d = Math.max(0.5, Math.hypot(dx, dz)), own = lists.home.getW(at) * Math.PI * 2, mx = f.x - x, mz = f.z - z, m = Math.max(0.5, Math.hypot(mx, mz));
      lists.off.setXYZW(at, time + d * 0.035 + (own % 0.35), dx / d + (mx / m) * 1.3 + Math.cos(own) * 0.35, dz / d + (mz / m) * 1.3 + Math.sin(own) * 0.35, high * (0.7 + ((own * 7) % 0.6)));
    }
    lists.off.needsUpdate = true;
  };

  return {
    group,
    step(delta: number, camera: THREE.Camera) {
      const st = useGameStore.getState(), p = st.playerPosition, here = getClimateSeed();
      time += delta;
      flock.uniforms.uTime.value = sky.uniforms.uTime.value = time;
      lightBirds(flock.uniforms); lightBirds(sky.uniforms);
      group.visible = inTheDark() < 0.5;
      if (!p) return;
      if (seed !== here) { seed = here; gone.clear(); for (let i = 0; i < FLOCKS; i++) empty(i); }
      const speed = delta > 0 ? Math.hypot(p.x - wx, p.z - wz) / delta : 0, day = cycleFraction(st.gameTime);
      wx = p.x; wz = p.z;
      for (let i = 0; i < FLOCKS; i++) {
        const { flock: f, went, y } = seats[i]!;
        if (!f) continue;
        const far = Math.hypot(f.x - p.x, f.z - p.z);
        if (went < NEVER ? time - went > FLIES : far > SEEN * 1.25) empty(i);
        else if (went === NEVER && group.visible && Math.abs(p.y - y) < OVER && scares(far, speed, f.kind)) { scare(i, p.x, p.z); playWings(f.kind, far, camera, f); }
      }
      // By night they sleep in the trees. Else the nearest square whose flock is not here yet, one a look.
      if ((looks += delta) > 0.4 && group.visible) {
        looks = 0;
        const free = seats.findIndex((s) => !s.flock);
        if (free >= 0 && day < 0.5) {
          const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
          let best: Flock | null = null, near = SEEN;
          const ask = (f: Flock | null) => {
            if (!f || seats.some((s) => s.flock?.key === f.key) || time - (gone.get(f.key) ?? -NEVER) < AWAY) return;
            const d = Math.hypot(f.x - p.x, f.z - p.z);
            if (d < near && (d > 34 || time < 20)) { near = d; best = f; } // nobody sees them come out of the air
          };
          ask(DOVES);
          for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) ask(flockIn(cx + i, cz + j, Number(here) || 0, biomeAt));
          if (best && st.getMobGroundLevel) settle(free, best, st.getMobGroundLevel);
        }
      }
      // Birds that sit out of sight are not asked about: the five flocks are 46,000 triangles. One in the air may be anywhere.
      _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
      const last = seats.findLastIndex(({ flock: f, went, y }) => f !== null && (went < NEVER || _frustum.intersectsSphere(_round.set(_at.set(f.x, y + 1, f.z), KINDS[f.kind].round + 2))));
      near.visible = last >= 0; body.instanceCount = (last + 1) * IN_FLOCK;
      const { uMiddle, uGather, uRound, uTint, uTintTip, uSail } = sky.uniforms, want = dusk(day, skyWeather.storm);
      gather = time < 3 ? want : gather + Math.sign(want - gather) * Math.min(Math.abs(want - gather), delta / 9);
      uGather.value = gather;
      many.instanceCount = SAILS + (gather > 0 ? SKY[st.qualityTier] : 0);
      over(p);
      // The great flock keeps to one place while the player goes about near it, and comes along when they leave.
      uMiddle.value.lerp(swirl, gather > 0 && time > 3 ? Math.min(1, delta * 0.12) : 1);
      uRound.value.set(round.x, round.y, round.z, white ? 24 : 34);
      const as = white ? KINDS.gull : null;
      uTint.value.setFromColor(colour.set(as ? as.back : '#5a4330')); uTintTip.value.setFromColor(colour.set(as ? as.tip : '#1d1713'));
      uSail.value = day < 0.53 ? (white ? 1.3 : 1.9) : 0;
    },
    dispose() { body.dispose(); many.dispose(); flock.material.dispose(); sky.material.dispose(); },
  };
}

/** The birds round the player (world/birds.ts). They come once the first picture of the world is there. */
export function BirdsView() {
  const [birds, setBirds] = useState<ReturnType<typeof makeBirds> | null>(null);
  useEffect(() => {
    let gone = false, mine: ReturnType<typeof makeBirds> | null = null;
    void shown().then(() => { if (!gone) setBirds(mine = makeBirds()); });
    return () => { gone = true; mine?.dispose(); };
  }, []);
  useFrame(({ camera }, delta) => birds?.step(Math.min(worldDelta(delta), 0.1), camera));
  return birds && <primitive object={birds.group} />;
}
