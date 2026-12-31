import { describe, it, expect } from 'vitest';
import { LOW_HEALTH_THRESHOLD, dangerNow, heartbeatPeriod, lowHealthIntensity } from './lowHealth.js';

describe('how near death the player is', () => {
  it('nothing at the threshold and over it, all of it at no health, and even between', () => {
    for (const health of [100, 50, LOW_HEALTH_THRESHOLD * 100]) expect(lowHealthIntensity(health, 100), `${health}`).toBe(0);
    expect(lowHealthIntensity(LOW_HEALTH_THRESHOLD * 50, 100)).toBeCloseTo(0.5, 10);
    for (const health of [0, -5]) expect(lowHealthIntensity(health, 100), `${health}`).toBe(1);
  });

  it('none once the player is dead: the heart does not beat on over the death screen', () => {
    expect(dangerNow({ isAlive: true, playerHealth: 0, maxHealth: 100 })).toBe(1);
    expect(dangerNow({ isAlive: false, playerHealth: 0, maxHealth: 100 })).toBe(0);
  });

  it('the heart beats faster the nearer it is', () => {
    expect(heartbeatPeriod(1)).toBeLessThan(heartbeatPeriod(0.5));
    expect(heartbeatPeriod(0.5)).toBeLessThan(heartbeatPeriod(0));
    expect(heartbeatPeriod(1)).toBeGreaterThan(0.3);
  });
});
