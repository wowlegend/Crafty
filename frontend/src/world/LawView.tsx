// LawView.tsx: what a law (law.ts) lets one see in the air. Under the great wind it is the wind itself: long white threads that run over the land, rise with it and now and
// then turn once in a loop, as a painter would draw it.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, cross, float, length, mix, normalize, positionGeometry, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
import { realDelta } from '../game/worldClock.ts';
import { landOver } from '../render/landOver.ts';
import { skyFrameRef } from '../render/mood.ts';
import { WIND_DIR } from '../render/wind.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { surfaceBlockUnderfoot } from './climate.ts';
import { lawOf } from './law.ts';
import { SEA_LEVEL } from './oceanProfile.ts';

const MANY = 44, ALONG = 64, ROUND_M = 90, LIFE_S = 5, RUNS_M = 84, LONG_M = 30;

/** A thread's way, `s` metres along it: over the ground it began on, swaying, up as the land goes up, and once round in a loop of `r` metres. */
const way = (from: Vec3, own: Vec4, s: Float): Vec3 => {
  const r = own.y, round = r.mul(Math.PI * 2), before = float(RUNS_M * 0.42), turn = clamp(s.sub(before), 0, round).toVar(), on = s.sub(turn).toVar(), a = turn.div(r.max(0.01)).toVar();
  const dir = vec2(...WIND_DIR), across = vec2(-WIND_DIR[1], WIND_DIR[0]), sway = sin(on.mul(0.085).add(own.x.mul(40))).mul(2.6), out = on.add(sin(a).mul(r));
  const flat = from.xz.add(dir.mul(out)).add(across.mul(sway.add(a.mul(r).mul(0.16))));
  return vec3(flat.x, from.y.add(own.z.mul(smoothstep(0, RUNS_M, on))).add(sin(on.mul(0.13).add(own.x.mul(17))).mul(0.9)).add(cos(a).oneMinus().mul(r)), flat.y) as unknown as Vec3;
};

function threads() {
  const strip = new THREE.PlaneGeometry(1, 1, ALONG, 1), g = new THREE.InstancedBufferGeometry();
  g.index = strip.index; g.setAttribute('position', strip.getAttribute('position'));
  const from = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4), own = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4);
  g.setAttribute('starts', from); g.setAttribute('its', own); g.instanceCount = MANY;
  const now = uniform(0), lit = uniform(new THREE.Color());
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const f = attribute<'vec4'>('starts', 'vec4') as unknown as Vec4, o = attribute<'vec4'>('its', 'vec4') as unknown as Vec4;
  const age = clamp((now as unknown as Float).sub(f.w).div(LIFE_S), 0, 1).toVar(), t = positionGeometry.x.add(0.5), head = age.mul(RUNS_M + LONG_M);
  const s = clamp(head.sub(t.oneMinus().mul(LONG_M)), 0, RUNS_M), here = way(f.xyz as unknown as Vec3, o, s).toVar(), ahead = way(f.xyz as unknown as Vec3, o, s.add(0.35));
  const toEye = cameraPosition.sub(here), far = length(toEye).toVar(), side = normalize(cross(ahead.sub(here), toEye));
  const thin = sin(t.mul(Math.PI)), wide = thin.mul(far.mul(0.0019).max(0.06)).mul(o.w);
  const world = here.add(side.mul(positionGeometry.y.mul(2)).mul(wide));
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
  m.colorNode = lit as unknown as Vec3;
  m.opacityNode = varying(thin.mul(smoothstep(0, 0.1, age)).mul(smoothstep(1, 0.86, age)).mul(smoothstep(3, 9, far)).mul(mix(float(0.85), float(0.35), smoothstep(30, 130, far)))).mul(smoothstep(1, 0.5, positionGeometry.y.abs().mul(2)));
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'wind-threads'; mesh.frustumCulled = false; mesh.renderOrder = 3;
  return { mesh, now, lit, from, own, dispose() { strip.dispose(); g.dispose(); m.dispose(); } };
}

const heightAt = (x: number, z: number) => Math.max(SEA_LEVEL, surfaceBlockUnderfoot(x, z).groundY);

function WindThreads() {
  const it = useMemo(threads, []), due = useRef(0);
  useEffect(() => () => it.dispose(), [it]);
  useFrame(({ camera }, frameDelta) => {
    const now = (it.now.value += realDelta(frameDelta)), { x: ex, z: ez } = camera.position, f = skyFrameRef.current;
    it.lit.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity * 0.35).lerp(f.keyColor, 0.5).multiplyScalar(0.75 + 0.5 * f.daylight);
    // One of them at most begins in a frame: each asks the land for two heights.
    const i = due.current; due.current = (i + 1) % MANY;
    if (now < it.from.getW(i) + LIFE_S && it.from.getW(i) !== 0) return;
    const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * ROUND_M, x = ex + Math.cos(a) * r - WIND_DIR[0] * RUNS_M * 0.5, z = ez + Math.sin(a) * r - WIND_DIR[1] * RUNS_M * 0.5, high = 1.6 + Math.random() ** 2 * 22;
    const y = heightAt(x, z), rise = Math.max(heightAt(x + WIND_DIR[0] * RUNS_M, z + WIND_DIR[1] * RUNS_M), heightAt(x + WIND_DIR[0] * RUNS_M * 0.5, z + WIND_DIR[1] * RUNS_M * 0.5)) - y;
    it.from.setXYZW(i, x, y + high, z, now + (it.from.getW(i) === 0 ? -Math.random() * LIFE_S : Math.random() * 1.5));
    it.own.setXYZW(i, Math.random(), Math.random() < 0.4 ? 1.1 + Math.random() * 1.5 : 0.001, Math.max(-6, rise), 0.7 + Math.random() * 0.9);
    it.from.needsUpdate = it.own.needsUpdate = true;
  });
  return <primitive object={it.mesh} />;
}

function ValleyAbove() {
  const it = useMemo(landOver, []);
  useEffect(() => () => it.dispose(), [it]);
  useFrame(({ camera }) => it.update(camera.position, skyFrameRef.current));
  return <primitive object={it.mesh} dispose={null} />;
}

export function LawView() {
  const law = useGameStore((s) => lawOf(s.worldSeed));
  return law === 'wind' ? <WindThreads /> : law === 'above' ? <ValleyAbove /> : null;
}
