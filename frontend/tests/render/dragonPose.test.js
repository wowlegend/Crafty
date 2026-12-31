// What the Shadow Dragon's body shows, read from the fight's record (dragon/pose.ts): the loop by how it moves,
// and the held clip by the fight's own timers.
import { describe, it, expect } from 'vitest';
import {
  dragonPose, makeDragonMemory, makeDragonPose, DRAGON_CLIP_S, ROAR_PEAK_S, DRAGON_HIT_MS, DRAGON_WALK_MPS,
} from '../../src/dragon/pose.ts';
import { createBossCombat } from '../../src/game/bossCombat.js';
import { DRAGON_MOVES, windUp } from '../../src/game/dragonMoves.js';

const DT = 1 / 60;
const AIM = { x: 0, y: 0, z: 10 };

// A dragon at `now`, stepped frame by frame along `path(t)` (seconds -> [x, y, z]) for `seconds`; returns the last pose.
function fly(rec, mem, path, from, seconds) {
  const out = makeDragonPose();
  for (let t = 0; t <= seconds + 1e-9; t += DT) {
    const [x, y, z] = path(t);
    dragonPose(rec, mem, from + t * 1000, x, y, z, DT, out);
  }
  return out;
}
const still = () => [0, 0, 0];

describe('the dragon body loop', () => {
  it('stands idle on the ground, and walks when it moves, its stride keeping pace', () => {
    const rec = createBossCombat();
    expect(fly(rec, makeDragonMemory(), still, 0, 1).loop).toBe('idle');
    const walk = fly(rec, makeDragonMemory(), (t) => [0, 0, t * DRAGON_WALK_MPS], 0, 1);
    expect(walk.loop).toBe('walk');
    expect(walk.rate).toBeCloseTo(1, 1);
    expect(fly(rec, makeDragonMemory(), (t) => [0, 0, t * DRAGON_WALK_MPS * 2], 0, 1).rate).toBeCloseTo(2, 1);
  });

  it('hovers in the air when it holds still, beats its wings to climb, and glides level or down', () => {
    const rec = createBossCombat();
    rec.airborne = true;
    expect(fly(rec, makeDragonMemory(), still, 0, 1).loop).toBe('hover');
    expect(fly(rec, makeDragonMemory(), (t) => [0, 2 * t, 5 * t], 0, 1).loop).toBe('flap');
    expect(fly(rec, makeDragonMemory(), (t) => [0, 0, 5 * t], 0, 1).loop).toBe('glide');
    expect(fly(rec, makeDragonMemory(), (t) => [0, -3 * t, 5 * t], 0, 1).loop).toBe('glide');
  });

  it('does not flicker between loops: a new one is taken only once it has held a moment', () => {
    const rec = createBossCombat();
    rec.airborne = true;
    const mem = makeDragonMemory();
    fly(rec, mem, (t) => [0, 0, 5 * t], 0, 1);
    expect(mem.loop).toBe('glide');
    // A climb a tenth of a second long (half a period of a quick bob) does not change it.
    const out = fly(rec, mem, (t) => [0, 3 * t, 5 + 5 * t], 1000, 0.1);
    expect(out.loop).toBe('glide');
  });
});

describe('the dragon body held clip', () => {
  it('scrubs a windup by how far through it the fight is, for each move its own tell', () => {
    for (const [move, clip, end] of [
      ['bite', 'windup_bite', DRAGON_CLIP_S.windup_bite], ['swoop', 'windup_bite', DRAGON_CLIP_S.windup_bite],
      ['fireball', 'windup_breath', DRAGON_CLIP_S.windup_breath], ['lava', 'windup_breath', DRAGON_CLIP_S.windup_breath],
      ['roar', 'roar', ROAR_PEAK_S], ['summon', 'roar', ROAR_PEAK_S],
    ]) {
      const rec = createBossCombat();
      const ms = DRAGON_MOVES[move].windupMs;
      windUp(move, rec, AIM, 1000 + ms);
      const out = makeDragonPose();
      dragonPose(rec, makeDragonMemory(), 1000 + ms / 2, 0, 0, 0, DT, out);
      expect(out.held, move).toBe(clip);
      expect(out.t, move).toBeCloseTo(end / 2, 3);
    }
  });

  it('strikes when a windup runs its course, from where the windup left off, and then lets go', () => {
    const rec = createBossCombat();
    const mem = makeDragonMemory();
    const out = makeDragonPose();
    windUp('roar', rec, AIM, 1900);
    dragonPose(rec, mem, 1890, 0, 0, 0, DT, out);
    expect(out.held).toBe('roar');
    // The move machine resolved it (game/dragonMoves.js stepDragon clears the record when the windup is due).
    rec.move = null; rec.castUntil = 0;
    dragonPose(rec, mem, 2000, 0, 0, 0, DT, out);
    expect(out.held).toBe('roar');
    expect(out.t).toBeCloseTo(ROAR_PEAK_S + 0.1, 3);
    dragonPose(rec, mem, 2000 + DRAGON_CLIP_S.roar * 1000, 0, 0, 0, DT, out);
    expect(out.held).toBeNull();

    windUp('bite', rec, AIM, 3520);
    dragonPose(rec, mem, 3510, 0, 0, 0, DT, out);
    rec.move = null; rec.windupUntil = 0;
    dragonPose(rec, mem, 3600, 0, 0, 0, DT, out);
    expect(out.held).toBe('bite');
    expect(out.t).toBeCloseTo(0.08, 3);
  });

  it('strikes nothing when a perfect dodge cancels the windup before its time', () => {
    const rec = createBossCombat();
    const mem = makeDragonMemory();
    const out = makeDragonPose();
    windUp('bite', rec, AIM, 1520);
    dragonPose(rec, mem, 1200, 0, 0, 0, DT, out);
    rec.move = null; rec.windupUntil = 0;
    dragonPose(rec, mem, 1216, 0, 0, 0, DT, out);
    expect(out.held).toBeNull();
  });

  it('flinches for the hit clip\'s length when its health drops, and not on the first frame it is seen', () => {
    const rec = createBossCombat();
    const mem = makeDragonMemory();
    const out = makeDragonPose();
    rec.health = 1000;
    dragonPose(rec, mem, 0, 0, 0, 0, DT, out);
    expect(out.held).toBeNull();
    rec.health = 950;
    dragonPose(rec, mem, 100, 0, 0, 0, DT, out);
    expect(out.held).toBe('hit');
    dragonPose(rec, mem, 100 + DRAGON_HIT_MS - 10, 0, 0, 0, DT, out);
    expect(out.held).toBe('hit');
    dragonPose(rec, mem, 100 + DRAGON_HIT_MS + 10, 0, 0, 0, DT, out);
    expect(out.held).toBeNull();
  });

  it('sags for as long as it is staggered or knocked down, over any windup or hit', () => {
    const rec = createBossCombat();
    const out = makeDragonPose();
    rec.health = 1000;
    const mem = makeDragonMemory();
    dragonPose(rec, mem, 0, 0, 0, 0, DT, out);
    rec.health = 900;
    rec.staggerUntil = 1500;
    windUp('bite', rec, AIM, 1520);
    dragonPose(rec, mem, 1000, 0, 0, 0, DT, out);
    expect(out.held).toBe('stagger');
    rec.staggerUntil = 0; rec.knockdownUntil = 4000;
    dragonPose(rec, mem, 3000, 0, 0, 0, DT, out);
    expect(out.held).toBe('stagger');
  });

  it('dies over everything, holding the last frame of its death once it has played', () => {
    const rec = createBossCombat();
    rec.staggerUntil = 9000;
    rec.dyingAt = 500;
    const out = makeDragonPose();
    dragonPose(rec, makeDragonMemory(), 1000, 0, 0, 0, DT, out);
    expect(out.held).toBe('death');
    expect(out.t).toBeCloseTo(0.5, 3);
    dragonPose(rec, makeDragonMemory(), 9000, 0, 0, 0, DT, out);
    expect(out.t).toBeCloseTo(DRAGON_CLIP_S.death, 3);
  });
});
