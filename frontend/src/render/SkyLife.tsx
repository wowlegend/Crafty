import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { materialColor, positionWorld, cameraPosition, normalize, vec4, float } from 'three/tsl';
import { useGameStore } from '../store/useGameStore.jsx';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { realDelta } from '../game/worldClock.ts';
import { DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND, CYCLE_UNITS } from '../game/dayNight.ts';
import { makeSkyClock, followSkyClock, resetSkyClock } from './skyClock.ts';
import { skyFrameRef, moodRef, liveCycle, captureCycle } from './mood.ts';
import { skyUniforms } from './skyDomeNodeMaterial.ts';
import { SkyDriver } from './skyDriver.ts';
import { cloudMap } from './cloudMapNode.ts';
import { AirLife } from './airNode.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import type { BiomeName } from '../world/biomeTable.ts';
import { LAIR_SITE } from '../world/heightAt.ts';

// The sky's moving parts under the WebGPU renderer (render/skyDriver.js, render/airNode.js), run once a frame after
// Atmosphere has published the hour. Mounted by WeatherSystem, which has moved the weather on by then.

const GREEN: ReadonlySet<BiomeName> = new Set<BiomeName>(['plains', 'meadow', 'forest', 'savanna']);

export function SkyLife() {
  const driver = useMemo(() => new SkyDriver(), []);
  const air = useMemo(() => new AirLife(), []);
  const clock = useMemo(makeSkyClock, []);
  const place = useMemo(() => ({ due: 0, green: 1, leafy: 0, ahead: new THREE.Vector2(0, -1) }), []);
  useEffect(() => () => air.dispose(), [air]);

  useFrame(({ gl, camera }, frameDelta) => {
    const delta = Math.min(realDelta(frameDelta), 0.25);
    const st = useGameStore.getState();
    const cap = isCaptureMode();
    if (cap) resetSkyClock(clock);
    const t = cap ? null : followSkyClock(clock, st.gameTime, delta, st.dawnRush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND);
    const sky = skyFrameRef.current;
    driver.update({
      renderer: gl as unknown as WebGPURenderer /* nothing else mounts this */, eye: camera.position, sky, mood: moodRef.current, cycle: cap ? captureCycle(st) : liveCycle(t),
      day: Number.isFinite(st.gameTime) ? Math.floor(st.gameTime / CYCLE_UNITS) : 0, uniforms: skyUniforms, delta, moving: !cap,
      // three's WebGL 2 stand-in is a browser with no GPU for WebGPU, often none at all: the smallest pictures.
      tier: gl.backend?.isWebGPUBackend === false ? 'low' : st.qualityTier,
    });
    air.group.visible = !cap && !st.captureStudio;
    if (!air.group.visible) return;
    place.due -= delta;
    if (place.due <= 0) {
      place.due = 1.2;
      const here = surfaceBlockAt(camera.position.x, camera.position.z);
      place.green = GREEN.has(here.biome) ? 1 : 0.2;
      place.leafy = /forest|jungle/.test(here.biome) ? 1 : 0;
    }
    const toLair = Math.hypot(camera.position.x - LAIR_SITE.x, camera.position.z - LAIR_SITE.z);
    air.update({
      eye: camera.position, ahead: place.ahead.set(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[10]), delta, tier: st.qualityTier, sky, groundAt: st.getMobGroundLevel, meadow: place.green, leafy: place.leafy,
      lair: Math.max(1 - Math.max(0, toLair - 90) / 120, moodRef.current - 1),
    });
  });
  return <primitive object={air.group} />;
}

/** The sun the light shafts are cast from: as bright as the clouds in front of it let it be, so shafts break through gaps. */
export function createSunNodeMaterial() {
  const m = new MeshBasicNodeMaterial({ fog: false, toneMapped: false });
  const cover = cloudMap.node(normalize(positionWorld.sub(cameraPosition))).w;
  m.colorNode = vec4(materialColor.rgb.mul(float(1).sub(cover)), 1);
  m.name = 'sun (node)';
  return m;
}
