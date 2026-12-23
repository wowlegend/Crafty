import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.jsx';
import { TIERS } from './quality.js';
import { isCaptureMode, makeSeededRandom } from '../devtest/captureMode.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { fallsOn } from '../game/weather.ts';
import { createStormBed } from '../audio/stormBed.ts';
import { getAudioBridge } from '../audio/audioBridge.ts';
import { getClimateSeed, surfaceBlockAt } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { realDelta } from '../game/worldClock.ts';
import { skyWeather } from './skyWeather.ts';
import { advanceWeather, holdWeather } from './weatherFront.ts';
import { skyLife } from './skyLifeSlot.ts';
import type { WeatherKind } from '../game/weather.ts';

// THE WEATHER, once a frame: the plan for the hour (game/weather.js) over the country the player stands in, into
// render/skyWeather.js, which everything that shows it reads; the storm's darkening of the light (weatherMoodBoost), its
// sound and its notice. What falls is drawn by render/SkyLife.jsx under WebGPU and by PlainFall under WebGL.
//
// Under capture the weather is fair, snapped to, so a captured frame never depends on when it was taken.

const FAIR = { cold: 0, dry: 0 };

export default function WeatherLoop() {
  const Sky = skyLife();
  const country = useMemo(() => ({ cold: 0, dry: 0, due: 0, known: false }), []);
  const bed = useRef<(NonNullable<ReturnType<typeof createStormBed>> & { level?: number }) | null>(null);
  const told = useRef<'fair' | 'rain' | 'snow' | 'dust' | 'clear'>('fair');
  const heard = useRef(0); // the boost the store last heard from here: a value pinned there by a test stands until it changes

  useEffect(() => {
    if (import.meta.env.DEV) registerTestHook('holdWeather', (kind: WeatherKind | null) => { holdWeather(kind); return skyWeather.held; });
    return () => bed.current?.stop();
  }, []);

  useFrame((_, frameDelta) => {
    const st = useGameStore.getState();
    const pos = st.playerPosition;
    if (!pos) return;
    const delta = realDelta(frameDelta); // the sky does not stop for a hitstop
    if (isCaptureMode()) {
      const held = skyWeather.held;
      holdWeather('fair');
      advanceWeather({ gameTime: 0, seed: 0, delta: 0, country: FAIR, snap: true });
      holdWeather(held);
      return;
    }
    country.due -= delta;
    if (country.due <= 0) {
      country.due = 0.7;
      const falls = fallsOn(surfaceBlockAt(pos.x, pos.z));
      country.cold = falls === 'snow' ? 1 : 0;
      country.dry = falls === 'none' ? 1 : 0;
    }
    advanceWeather({ gameTime: st.gameTime, seed: getClimateSeed(), delta, country, snap: !country.known });
    country.known = true;

    // The store hears of it in steps the eye cannot see: a write a frame would wake every subscriber.
    const w = skyWeather;
    const boost = w.storm < 0.01 ? 0 : w.storm;
    if (Math.abs(boost - heard.current) > 0.02 || (boost === 0) !== (heard.current === 0)) { heard.current = boost; st.setWeatherMoodBoost(boost); }

    const loud = Math.min(1, Math.max(w.rain, w.snow * 0.35, w.dust * 0.7) * 0.9);
    const { ctx, busInput } = getAudioBridge();
    if (ctx && busInput) {
      if (!bed.current && loud > 0.05) bed.current = createStormBed(ctx, busInput);
      const b = bed.current;
      if (b && loud > 0.05) {
        if (!b.active) { b.start(); b.level = 0; }
        if (Math.abs(loud - (b.level ?? 0)) > 0.06) { b.level = loud; b.setIntensity(loud); }
      } else if (b?.active) b.stop();
    }

    // One notice as a front arrives and one as it goes.
    const now = w.rain > 0.2 ? 'rain' : w.snow > 0.35 ? 'snow' : w.dust > 0.3 ? 'dust' : Math.max(w.rain, w.snow, w.dust) < 0.06 ? 'clear' : told.current;
    if (now !== told.current) {
      const from = told.current;
      told.current = now;
      if (now !== 'clear') st.addNotification?.(`notice.weather.${now}`, 'info');
      else if (from !== 'fair') st.addNotification?.('notice.weather.clear', 'success');
    }
  });
  return Sky ? <Sky /> : <PlainFall />;
}

const rainMaterial = new THREE.MeshBasicMaterial({ color: '#A9C6D3', transparent: true, opacity: 0.4, depthWrite: false });
const snowMaterial = new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
const _at = new THREE.Object3D();
const BOX = 36;

const wrap = (v: number, eye: number) => ((((v - eye) % BOX) + BOX) % BOX) - BOX / 2 + eye;

/** Rain or snow under WebGL: a box of streaks or flakes round the player, wrapped as they fall, each down to the roof, the
 *  ground or the water under it. */
function PlainFall() {
  const rain = useRef<THREE.InstancedMesh>(null);
  const snow = useRef<THREE.InstancedMesh>(null);
  const tier = useGameStore((s) => s.qualityTier);
  const count = Math.round(400 * (TIERS[tier] || TIERS.low).weather);
  const drops = useMemo(() => {
    const r = makeSeededRandom('plain-fall');
    return Array.from({ length: count }, () => [r() * BOX, r() * BOX, r() * BOX, 0.8 + r() * 0.5]);
  }, [count]);
  // Where each streak and each flake was, and what it falls on: asked again as it starts from the top or changes column.
  const falls = useMemo(() => [0, 1].map(() => drops.map(() => ({ x: NaN, y: 0, z: NaN, floor: SEA_LEVEL }))), [drops]);
  const t = useRef(0);
  useFrame(({ camera }, delta) => {
    t.current += realDelta(delta);
    const groundAt = useGameStore.getState().getMobGroundLevel;
    for (let kind = 0; kind < 2; kind++) {
      const mesh = (kind ? snow : rain).current, amount = kind ? skyWeather.snow : skyWeather.rain;
      const speed = kind ? 3 : 18, below = kind ? 0 : 0.5; // half a streak
      if (!mesh) continue;
      mesh.visible = amount > 0.05;
      if (!mesh.visible) continue;
      mesh.count = Math.ceil(count * amount);
      const c = camera.position;
      for (let i = 0; i < mesh.count; i++) {
        const [dx, dy, dz, pace] = drops[i], f = falls[kind][i];
        const x = wrap(dx, c.x), y = wrap(dy - t.current * speed * pace, c.y), z = wrap(dz, c.z);
        if (y > f.y || !(Math.abs(x - f.x) + Math.abs(z - f.z) < 1)) f.floor = Math.max(groundAt?.(x, z) ?? SEA_LEVEL, SEA_LEVEL);
        f.x = x; f.y = y; f.z = z;
        _at.position.set(x, y, z);
        _at.scale.setScalar(y - below > f.floor ? 1 : 0);
        _at.updateMatrix();
        mesh.setMatrixAt(i, _at.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return (
    <group>
      <instancedMesh ref={rain} args={[undefined, rainMaterial, count]} frustumCulled={false} visible={false}>
        <boxGeometry args={[0.02, 1.0, 0.02]} />
      </instancedMesh>
      <instancedMesh ref={snow} args={[undefined, snowMaterial, count]} frustumCulled={false} visible={false}>
        <planeGeometry args={[0.09, 0.09]} />
      </instancedMesh>
    </group>
  );
}
