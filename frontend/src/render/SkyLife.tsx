import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { materialColor, positionWorld, cameraPosition, normalize, vec4, float } from 'three/tsl';
import { useGameStore } from '../store/useGameStore.jsx';
import { realDelta } from '../game/worldClock.ts';
import { DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND, CYCLE_UNITS } from '../game/dayNight.ts';
import { lawLook } from './lawLook.ts';
import { makeSkyClock, followSkyClock } from './skyClock.ts';
import { skyFrameRef, moodRef, liveCycle } from './mood.ts';
import { skyUniforms } from './skyDomeNodeMaterial.ts';
import { bowAt, Rainbow } from './rainbow.ts';
import { MistSea } from './seaOfMistNode.ts';
import { mistSeaAt } from './seaOfMist.ts';
import { SkyDriver } from './skyDriver.ts';
import { skyWeather } from './skyWeather.ts';
import { noSky } from './country.ts';
import { cloudMap } from './cloudMapNode.ts';
import { rangeOver } from './rangeLook.ts';
import type { Vec3 } from '../types/nodes.ts';
import { AirLife } from './airNode.ts';
import { climateNoise, lawHere, surfaceBlockAt } from '../world/climate.ts';
import { bloomOver, newBloom } from '../world/blooms.ts';
import type { BiomeName } from '../world/biomeTable.ts';
import { LAIR_SITE } from '../world/heightAt.ts';
import { ruinsHere } from './trees/ruinsHere.ts';

// The sky's moving parts (render/skyDriver.ts, render/airNode.ts), run once a frame after
// Atmosphere has published the hour. Mounted by WeatherSystem, which has moved the weather on by then.

const GREEN: ReadonlySet<BiomeName> = new Set<BiomeName>(['plains', 'meadow', 'forest', 'savanna']);

/** Of all the petals a great tree sheds, those that rise from a field in flower; and where one is looked for round the eye, metres. */
const PETALS = 0.3, ROUND = [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]] as const;
const petals = newBloom(), _c = new THREE.Color();

export function SkyLife() {
  const driver = useMemo(() => new SkyDriver(), []);
  const air = useMemo(() => new AirLife(), []);
  const sea = useMemo(() => new MistSea(useGameStore.getState().qualityTier === 'low'), []);
  const bow = useMemo(() => new Rainbow(), []);
  const clock = useMemo(makeSkyClock, []);
  const place = useMemo(() => ({ due: 0, green: 1, leafy: 0, shed: { much: 0, colour: '#FFFFFF' }, ahead: new THREE.Vector2(0, -1) }), []);
  useEffect(() => () => { air.dispose(); sea.dispose(); bow.dispose(); }, [air, sea, bow]);

  useFrame(({ gl, camera }, frameDelta) => {
    const delta = Math.min(realDelta(frameDelta), 0.25);
    const st = useGameStore.getState();
    const t = followSkyClock(clock, st.gameTime, delta, st.dawnRush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND);
    const sky = skyFrameRef.current;
    // The day by the sky's own clock, which follows the game's: by the other it was a second of the next day before the sun was up.
    const day = Number.isFinite(t) ? Math.floor(t / CYCLE_UNITS) : 0, w = skyWeather;
    driver.update({
      renderer: gl as unknown as WebGPURenderer /* nothing else mounts this */, eye: camera.position, sky, mood: moodRef.current, cycle: liveCycle(t),
      day, uniforms: skyUniforms, delta,
      tier: st.qualityTier,
    });
    const shut = noSky();
    bow.update(camera.position, sky, shut ? 0 : bowAt(w, sky.sunDir[1], moodRef.current - 1));
    sea.update(camera.position, sky, shut || lawHere() === 'mirror' || lawHere() === 'wind' ? 0 : mistSeaAt(liveCycle(t), day, Math.max(w.deck, w.storm, w.dust, w.snow, moodRef.current - 1, sky.blood)), delta);
    place.due -= delta;
    if (place.due <= 0) {
      place.due = 1.2;
      const here = surfaceBlockAt(camera.position.x, camera.position.z);
      place.green = GREEN.has(here.biome) ? 1 : 0.2;
      place.leafy = /forest|jungle/.test(here.biome) ? 1 : 0;
      place.shed.much = 0;
      for (const { kind, x, z, leaf } of ruinsHere.list) {
        const much = kind === 'eldertree' || kind === 'temple' ? 1 - THREE.MathUtils.smoothstep(Math.hypot(x - camera.position.x, z - camera.position.z), 45, 110) : 0;
        if (much > place.shed.much) place.shed = { much, colour: leaf };
      }
      if (lawLook.bloom.value) place.shed = { much: 1, colour: '#FFC2DA' };
      if (lawHere() === 'caps') place.shed = { much: 0.6, colour: '#F0E2FF' }; // their spores
      if (lawHere() === 'deep') place.shed = { much: 0.35, colour: '#DDFBF4' }; // what sinks through a sea
      if (lawHere() === 'wind') place.shed = { much: 0.8, colour: '#E9C24A' };
      // And a river of flowers (world/blooms.ts) lets the wind have some of its own, a little way out from it too.
      for (const [dx, dz] of ROUND) {
        const { share, rgb } = bloomOver(climateNoise(), camera.position.x + dx, camera.position.z + dz, petals);
        if (share * PETALS > place.shed.much) place.shed = { much: share * PETALS, colour: `#${_c.setRGB(...rgb).getHexString()}` };
      }
    }
    const toLair = Math.hypot(camera.position.x - LAIR_SITE.x, camera.position.z - LAIR_SITE.z);
    air.update({
      eye: camera.position, ahead: place.ahead.set(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[10]), delta, tier: st.qualityTier, sky, groundAt: st.getMobGroundLevel, meadow: place.green, leafy: place.leafy, shed: place.shed,
      lair: lawHere() === 'ember' ? 1 : Math.max(1 - Math.max(0, toLair - 90) / 120, moodRef.current - 1),
    });
  });
  return <><primitive object={air.group} /><primitive object={sea.mesh} /><primitive object={bow.mesh} /></>;
}

/** The sun the light shafts are cast from: as bright as the clouds and the mountains in front of it let it be, so shafts break through gaps. */
export function createSunNodeMaterial() {
  const m = new MeshBasicNodeMaterial({ fog: false, toneMapped: false });
  const dir = normalize(positionWorld.sub(cameraPosition)).toVar(), cover = cloudMap.node(dir).w;
  m.colorNode = vec4(materialColor.rgb.mul(float(1).sub(cover)).mul(float(1).sub(rangeOver(dir as Vec3))), 1);
  m.name = 'sun';
  return m;
}
