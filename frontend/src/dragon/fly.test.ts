// The dragon as a friend's page draws it, where only the leader's word on its place and its heading comes (net/dragonFeed.ts).
import { afterEach, expect, it } from 'vitest';
import * as THREE from 'three';
import { bossCombat, den, resetBossCombat } from '../game/bossCombat.ts';
import { tickWorldClock, worldNow } from '../game/worldClock.ts';
import { dragonFeed } from '../net/dragonFeed.ts';
import { setNetRole } from '../net/role.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { stepFlight } from './fly.ts';
import { makeSelf, type Frame } from './self.ts';

const GROUND = 20;
afterEach(() => { setNetRole('solo'); dragonFeed.reset(); resetBossCombat(bossCombat); });

/** How far it leans over, radians, as it turns after somebody who runs round it, `up` metres over the ground. */
function leans(up: number) {
  useGameStore.setState({ getMobGroundLevel: () => GROUND, isAlive: true, litShrines: [] });
  den.x = den.z = 0;
  Object.assign(bossCombat, { active: true, health: 300, maxHealth: 700 });
  setNetRole('guest', () => true);
  const d = makeSelf({ current: [0, GROUND + up, 0] }), group = new THREE.Group();
  let t = 5000, most = 0;
  tickWorldClock(t);
  for (let i = 0; i < 90; i++) {
    tickWorldClock(t += 1000 / 60);
    const a = (i / 60) * 2.1;
    dragonFeed.pose = { x: 0, y: GROUND + up, z: 0, yaw: Math.atan2(Math.sin(a), Math.cos(a)), stagger: 0, down: 0, heardAt: worldNow() };
    stepFlight(d, { now: worldNow(), delta: 1 / 60, tier: 0, phase: 1, group } as Frame, { speed: 5.5, damage: 22 }, { x: Math.sin(a) * 9, y: GROUND + 1.62, z: Math.cos(a) * 9 });
    most = Math.max(most, Math.abs(group.rotation.z));
  }
  return most;
}

it('stands level on the ground as it turns there, and banks in the air', () => {
  expect(leans(12)).toBeGreaterThan(0.3);
  expect(leans(0.8)).toBeLessThan(0.05);
});
