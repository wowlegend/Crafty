// FireflyWood.tsx: the fireflies of the woods round the player (world/fireflies.ts), from late dusk to before dawn on a dry night, and the light their wave throws on the
// undergrowth as it passes.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Object3D } from 'three';
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { worldDelta } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { shown } from '../utils/turns.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { getClimateSeed, surfaceBlockAt } from '../world/climate.ts';
import { fireflyIn, SQUARE_M, WAVE_S, waveAt } from '../world/fireflies.ts';
import { makeFireflies } from './fireflyLook.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';
import { skyFrameRef } from './mood.ts';
import { skyWeather } from './skyWeather.ts';

/** Squares along a side, fireflies in one, and whether their wave lights the ground: a phone has two lights in all, and they are the lanterns'. */
const MANY = { low: [16, 3, false], med: [20, 5, true], high: [24, 6, true] } as const;
/** Squares looked at in a frame. */
const LOOKS = 5;
const landAt = (x: number, z: number) => surfaceBlockAt(Math.floor(x), Math.floor(z));

function makeWood(side: number, each: number, lights: boolean) {
  const look = makeFireflies(side * side * each), glow = makeLightRequest(), owner = new Int32Array(side * side * 2).fill(1 << 30), half = side / 2;
  const order = Array.from({ length: side * side }, (_, i) => [i % side - half, Math.floor(i / side) - half] as const).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const { array } = look.places as unknown as { array: Float32Array }, was = { x: NaN, z: NaN };
  let next = 0, seed: unknown, speed = 0, still = 0, hush = 0;
  look.mesh.visible = false; look.reach.value = half * SQUARE_M;
  glow.anchor = new Object3D(); glow.color.set('#d6ee72'); glow.distance = 20; glow.decay = 1.3; glow.lightsHands = false;
  return {
    look, glow, lights,
    /** One frame of `delta` seconds. While the game stands still every square is looked at in one. */
    step(delta: number) {
      const st = useGameStore.getState(), p = st.playerPosition, sky = skyFrameRef.current, here = getClimateSeed();
      const wet = Math.max(skyWeather.rain, skyWeather.snow, skyWeather.storm), there = p && !GameMethods.mission?.apart() && !st.submerged ? sky.motes * (1 - sky.blood) * Math.max(0, 1 - wet * 2.5) * (1 - inTheDark()) : 0;
      look.bright.value = there * 1.5; look.mesh.visible = there > 0.01;
      glow.intensity = 0;
      if (!p || there <= 0.01) return;
      if (seed !== here) { seed = here; owner.fill(1 << 30); next = 0; }
      // The squares nearest first; one that the player has left behind becomes the one that comes in on the other side.
      const cx = Math.round(p.x / SQUARE_M), cz = Math.round(p.z / SQUARE_M);
      let asked = 0;
      for (let n = 0; n < order.length && asked < (delta === 0 ? 1e9 : LOOKS); n++) {
        const [dx, dz] = order[next]!, x = cx + dx, z = cz + dz, slot = (((z % side) + side) % side) * side + (((x % side) + side) % side);
        next = (next + 1) % order.length;
        if (owner[slot * 2] === x && owner[slot * 2 + 1] === z) continue;
        owner[slot * 2] = x; owner[slot * 2 + 1] = z; asked++;
        for (let k = 0; k < each; k++) fireflyIn(x, z, k, Number(here) || 0, landAt, array, (slot * each + k) * 4);
      }
      if (asked) look.places.needsUpdate = true;
      const gone = Number.isNaN(was.x) ? 0 : Math.hypot(p.x - was.x, p.z - was.z);
      was.x = p.x; was.z = p.z;
      if (delta > 0) speed += (Math.min(12, gone / delta) - speed) * Math.min(1, delta * 5);
      still = speed < 0.3 ? Math.min(1, still + delta / 7) : Math.max(0, still - delta * 0.7);
      hush = speed > 5 ? Math.min(1, hush + delta * 3) : Math.max(0, hush - delta * 0.35);
      const t = (st.gameTime / GAME_UNITS_PER_SECOND) % (WAVE_S * 720);
      look.time.value = t; look.hero.set(p.x, p.z, hush, still * still * (3 - 2 * still));
      if (!lights) return;
      // As it passes over the player it lights what grows there.
      let near = 0;
      for (let i = 0; i < array.length; i += 4) if (array[i + 3]! >= 0 && Math.abs(array[i]! - p.x) < 13 && Math.abs(array[i + 2]! - p.z) < 13) near++;
      glow.anchor!.position.set(p.x, p.y + 2.4, p.z); glow.anchor!.updateMatrixWorld();
      glow.intensity = there * waveAt(p.x, p.z, t) * Math.min(1, near / 60) * (1 - 0.8 * hush) * 11;
    },
    dispose() { glow.intensity = 0; look.dispose(); },
  };
}

/** They come once the first picture of the world is there. */
export function FireflyWood() {
  const tier = useGameStore((s) => s.qualityTier), [side, each, lights] = MANY[tier as keyof typeof MANY] ?? MANY.med;
  const [ready, setReady] = useState(false), wood = useMemo(() => (ready ? makeWood(side, each, lights) : null), [ready, side, each, lights]), gone = useRef(false);
  useEffect(() => { gone.current = false; void shown().then(() => { if (!gone.current) setReady(true); }); return () => { gone.current = true; }; }, []);
  useEffect(() => { if (!wood) return; const off = wood.lights ? registerPooledLight(wood.glow) : null; return () => { off?.(); wood.dispose(); }; }, [wood]);
  useFrame((_, delta) => wood?.step(Math.min(worldDelta(delta), 0.1)));
  return wood && <primitive object={wood.look.mesh} />;
}
