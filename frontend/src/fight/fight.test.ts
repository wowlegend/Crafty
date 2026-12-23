import { describe, expect, it } from 'vitest';
import { begin, fighterDelta, keepApart, makeFighter, person, stepFighter, type Fighter } from './fighter.ts';
import { strike, type Landed, type Rules } from './strike.ts';
import { HUSK } from './moves/husk.ts';
import { SWORD } from './moves/sword.ts';
import type { Move } from './types.ts';

const rules = (hp = 1e9): Rules => { let left = hp; return { poise: () => 60, hurt: (b) => { left -= b.damage; return left <= 0 ? 'killed' : null; } }; };
const pair = (gap: number) => {
  const me = makeFighter('me', 0, { shape: person(1.65, 0.5) });
  const husk = makeFighter('husk', 1, { z: gap, yaw: Math.PI, shape: person(1.98, 0.66), mass: 1.15 });
  return { me, husk };
};
/** Plays `seconds` of `by`'s move against `to`, at `fps`, and answers what landed and when. */
function play(by: Fighter, to: Fighter, seconds: number, { fps = 60, law = rules(), on = (_ms: number) => {} } = {}) {
  const landed: (Landed & { ms: number; off: number; then: string | undefined })[] = [], all = [by, to];
  for (let t = 0; t < seconds; t += 1 / fps) {
    on(t * 1000);
    for (const f of all) stepFighter(f, 1 / fps, all, (a, b, hit) => { const { ms } = hit, l = strike(a, b, a.move as Move, hit, law, {}, SWORD.parry); landed.push({ ...l, ms, off: Math.hypot(hit.at.x - b.x, hit.at.z - b.z), then: b.move?.id }); });
    keepApart(all, 1 / fps);
  }
  return landed;
}

describe('a blow', () => {
  it('lands where the edge meets the body, while it is live, at any frame rate', () => {
    for (const fps of [20, 60, 144]) for (const id of ['light1', 'light2', 'light3', 'heavy', 'riposte'] as const) {
      const { me, husk } = pair(1.7), move = SWORD[id];
      begin(me, move, husk);
      const [hit] = play(me, husk, 1.4, { fps });
      expect(hit, `${id} at ${fps}`).toBeTruthy();
      expect(hit.ms).toBeGreaterThanOrEqual(move.live[0][0]);
      expect(hit.ms).toBeLessThanOrEqual(move.live[0][1]);
      expect(hit.off).toBeLessThan(0.5);
    }
  });

  it('meets nobody out of its reach, and each body once', () => {
    const far = pair(5);
    begin(far.me, SWORD.light1, null);
    expect(play(far.me, far.husk, 1)).toHaveLength(0);
    const { me, husk } = pair(1.5);
    begin(me, SWORD.light1, husk);
    expect(play(me, husk, 1)).toHaveLength(1);
  });

  it('holds only the two who meet', () => {
    const { me, husk } = pair(1.6), other = makeFighter('friend', 0, { x: 4 });
    begin(me, SWORD.light3, husk);
    play(me, husk, 0.27);
    expect(me.held > 0 && husk.held > 0).toBe(true);
    expect(fighterDelta(me, 1 / 60)).toBeLessThan(0.002);
    expect(fighterDelta(other, 1 / 60)).toBeCloseTo(1 / 60);
  });

  it('drives the struck one away', () => {
    const { me, husk } = pair(1.6);
    begin(me, SWORD.heavy, husk);
    play(me, husk, 1.4);
    expect(husk.z - me.z).toBeGreaterThan(2.2);
  });
});

describe('a defence', () => {
  const swung = (move: Move, prepare: (me: Fighter, ms: number) => void) => {
    const { me, husk } = pair(1.9);
    begin(husk, move, me);
    return { me, husk, landed: play(husk, me, 1.2, { on: (ms) => prepare(me, ms) }) };
  };
  const raise = (when: number) => (me: Fighter, ms: number) => { if (ms >= when && !me.guard.up && me.guard.since > 1e8) me.guard = { up: true, since: 0 }; };

  it('raised in time turns the blow away and throws the attacker open', () => {
    const { husk, landed } = swung(HUSK.swipeR, raise(500));
    expect(landed[0].answer).toBe('parried');
    expect(husk.reaction?.kind).toBe('reel');
    expect(landed[0].then).toBe('sword.parry');
  });
  it('raised early only stops it', () => { expect(swung(HUSK.swipeR, raise(100)).landed[0].answer).toBe('guarded'); });
  it('does not hold against a heavy blow', () => { expect(swung(HUSK.slam, raise(100)).landed[0].answer).toBe('guardBroke'); });
  it('a dodge as it falls leaves it nothing to hit', () => {
    const { landed } = swung(HUSK.slam, (me, ms) => { if (ms >= 860 && ms < 880) begin(me, SWORD.dodgeL); });
    expect(landed.every((l) => l.answer === 'dodged')).toBe(true);
  });
});

it('a killing blow says so', () => {
  const { me, husk } = pair(1.6);
  begin(me, SWORD.light1, husk);
  expect(play(me, husk, 0.4, { law: rules(0.5) })[0].answer).toBe('killed');
  expect(husk.dead).toBe(true);
});
