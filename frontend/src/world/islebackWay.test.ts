import * as THREE from 'three';
import { expect, it } from 'vitest';
import { sampleScript } from '../render/colourScript.ts';
import { resolveKeyLight } from '../render/keyLight.ts';
import { HUB_FIRE, HUB_FOOT_Y } from './hubLayout.ts';
import { LIP, SQUARE, fallen, layWay, newPose, poseAt, trails, visitAt } from './islebackWay.ts';

const FIRST = visitAt(360)!, flat = () => 50;

it('comes over the fire before a new world is three minutes old, and then most days, and has always gone home before it comes again', () => {
  const p = poseAt(FIRST.at, layWay(FIRST, flat), newPose());
  expect(Math.hypot(p.at.x - HUB_FIRE.x, p.at.z - HUB_FIRE.z)).toBeLessThan(1);
  const seen = new Set<number>();
  for (let clock = 0; clock < 1200 * 10; clock += 5) { const v = visitAt(clock); if (v) seen.add(v.at); }
  expect([...seen].sort((a, b) => a - b).slice(0, 5)).toEqual([360, 910, 1775, 3310, 4945]);
  const all = [...seen].sort((a, b) => a - b).map((at) => visitAt(at)!);
  for (let i = 2; i < all.length; i++) expect(all[i].at - 165, `${all[i].at}`).toBeGreaterThan(all[i - 1].at + all[i - 1].ends);
  expect(visitAt(640)).toBeNull();
  expect([...seen].map((at) => visitAt(at)!.stops).slice(0, 4), 'only over a new world does it not stop').toEqual([false, false, true, true]);
});

it('sends its shadow ahead, over the fire well before it is there itself', () => {
  for (const clock of [360, 910, 1775, 3310]) {
    const v = visitAt(clock)!, way = layWay(v, flat), p = newPose();
    let first = Infinity;
    for (let t = v.at - 160; t < v.at; t += 2) {
      const f = (t / 1200) % 1, [x, y, z] = resolveKeyLight([-55, 48, -52], f, sampleScript(f)).keyDir, { at } = poseAt(t, way, p), long = (at.y - 50) / y;
      if (Math.hypot(at.x - x * long - HUB_FIRE.x, at.z - z * long - HUB_FIRE.z) < 60) first = Math.min(first, t);
    }
    expect(v.at - first, `the visit at ${v.at}`).toBeGreaterThan(30);
  }
});

it('keeps well over the highest hill on its way, never jumps, and is not there where its way begins and ends', () => {
  for (const clock of [360, 910, 1775, 3310, 4945]) {
    const v = visitAt(clock)!, ground = (x: number, z: number) => (Math.hypot(x + 250, z + 200) < 90 ? 170 : 48), way = layWay(v, ground), p = newPose(), was = new THREE.Vector3(), heads = new THREE.Vector2();
    for (let t = -165; t <= v.ends; t += 0.5) {
      poseAt(v.at + t, way, p);
      for (const [dx, dz] of [[0, 0], [50, 0], [-50, 0], [0, 50], [0, -50]] as const) expect(p.at.y - ground(p.at.x + dx, p.at.z + dz)).toBeGreaterThan(45);
      if (t > -165) { expect(p.at.distanceTo(was)).toBeLessThan(5); expect(p.heads.dot(heads), `${clock} ${t}: it is turned at once`).toBeGreaterThan(0.995); }
      if (t === -165 || t === v.ends) expect(p.here).toBe(0);
      was.copy(p.at); heads.copy(p.heads);
    }
  }
});

it('stops for the fire: its water falls on the square for a good while, three times, with a ride round the land and one over the village between that nobody is thrown off', () => {
  for (const clock of [1775, 3310, 4945]) {
    const v = visitAt(clock)!, way = layWay(v, flat), p = newPose(), wet: number[] = [];
    let far = 0;
    for (let t = -40; t <= v.ends - 20; t++) {
      const { at, heads, pace, bank } = poseAt(v.at + t, way, p), ago = fallen(at.y + LIP.y - HUB_FOOT_Y), aft = LIP.z + trails(ago) * pace * 2.5;
      const x = at.x - heads.y * LIP.x - heads.x * aft, z = at.z + heads.x * LIP.x - heads.y * aft;
      if (Math.hypot(x - SQUARE.x, z - SQUARE.z) < 9) wet.push(t);
      if (t > 0 && t < v.back) far = Math.max(far, Math.hypot(at.x, at.z));
      if (t >= 0) expect(Math.abs(bank)).toBeLessThan(0.21);
    }
    const half = (v.back + v.lets) / 2, here = [wet.filter((t) => t < v.back / 2), wet.filter((t) => t > v.back / 2 && t < half), wet.filter((t) => t > half)];
    for (const w of here) expect(w.length, `${clock}: ${w}`).toBeGreaterThan(12); // two and a half units a second
    expect(v.back / 2.5).toBeGreaterThan(120); expect(v.back / 2.5).toBeLessThan(260);
    expect((v.lets - v.back) / 2.5, 'who gets on at the second stop has a ride too').toBeGreaterThan(60); expect((v.lets - v.back) / 2.5).toBeLessThan(120);
    expect(far).toBeGreaterThan(450);
  }
});
