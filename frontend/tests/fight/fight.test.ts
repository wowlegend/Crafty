// The fight on the moves that ship: every weapon's recorded blows, sampled from the packs on the hero's own skeleton, against a husk's.
import { describe, expect, it } from 'vitest';
import { begin, fighterDelta, makeFighter, person, stepFighter, type Fighter } from '../../src/fight/fighter.ts';
import { lightsOf } from '../../src/fight/moves/shapes.ts';
import { strike, type Landed, type Rules } from '../../src/fight/strike.ts';
import type { Move } from '../../src/fight/types.ts';
import { HUSK, KITS, STYLES, SWORD } from './kits.ts';

const rules = (hp = 1e9): Rules => { let left = hp; return { poise: () => 60, hurt: (b) => { left -= b.damage; return left <= 0 ? 'killed' : null; } }; };
const pair = (gap: number) => ({
  me: makeFighter('me', 0, { shape: person(1.65, 0.5), answers: SWORD }),
  husk: makeFighter('husk', 1, { z: gap, yaw: Math.PI, shape: person(1.98, 0.66), mass: 1.15, answers: HUSK }),
});
/** Nobody stands in anybody, as in the game: this much between their middles, metres; whoever weighs less gives more way, and one who is held gives none. */
const ROOM = 1.02;
function keepApart(all: readonly Fighter[], dt: number) {
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j];
    if (a.dead || b.dead || Math.abs(a.y + a.up - b.y - b.up) > 1.4) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1e-3, over = ROOM - d;
    if (over <= 0) continue;
    const k = Math.min(over, over * 14 * dt), wa = a.held > 0 ? 0 : b.mass, wb = b.held > 0 ? 0 : a.mass, w = wa + wb;
    if (w <= 0) continue;
    a.x -= (dx / d) * k * (wa / w); a.z -= (dz / d) * k * (wa / w);
    b.x += (dx / d) * k * (wb / w); b.z += (dz / d) * k * (wb / w);
  }
}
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
  it.each(STYLES)('of the %s lands on whoever stands in front, near or a lunge away, while its edge is live', (style) => {
    const names = [...Array.from({ length: lightsOf(style) }, (_, i) => `light${i + 1}`), 'heavy', 'charged', 'riposte', 'counter'];
    const missed: string[] = [];
    for (const id of names) for (const gap of [1.1, 1.7, 2.4]) {
      const { me, husk } = pair(gap), move = KITS[style][id];
      begin(me, move, husk);
      const [hit] = play(me, husk, 2);
      if (!hit || hit.ms < move.live[0][0] || hit.ms > move.live[move.live.length - 1][1] + 17 /* a graze is told as the edge goes dead */ || hit.off > 0.5) missed.push(`${id} at ${gap} m`);
    }
    expect(missed).toEqual([]);
  });

  it('lands at any frame rate', () => {
    for (const fps of [20, 60, 144]) {
      const { me, husk } = pair(1.7);
      begin(me, SWORD.light1, husk);
      expect(play(me, husk, 1.4, { fps }), `${fps} frames a second`).toHaveLength(1);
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
    for (let i = 0; i < 90 && !(husk.held > 0); i++) play(me, husk, 1 / 60);
    expect(me.held > 0 && husk.held > 0).toBe(true);
    expect(fighterDelta(me, 1 / 60)).toBeLessThan(0.002);
    expect(fighterDelta(other, 1 / 60)).toBeCloseTo(1 / 60);
  });

  it('drives the struck one away, the heavy further than the light', () => {
    const after = (id: string) => { const { me, husk } = pair(1.6); begin(me, SWORD[id], husk); play(me, husk, 1.6); return Math.hypot(husk.x, husk.z - 1.6); };
    expect(after('light1')).toBeGreaterThan(0.2);
    expect(after('heavy')).toBeGreaterThan(after('light1') + 0.4);
  });
});

describe('a defence', () => {
  const swung = (move: Move, prepare: (me: Fighter, ms: number) => void) => {
    const { me, husk } = pair(1.6);
    begin(husk, move, me);
    return { me, husk, landed: play(husk, me, 1.3, { on: (ms) => prepare(me, ms) }) };
  };
  const raise = (when: number) => (me: Fighter, ms: number) => { if (ms >= when && !me.guard.up && me.guard.since > 1e8) me.guard = { up: true, since: 0 }; };

  it('raised in time turns the blow away and throws the attacker open', () => {
    const { husk, landed } = swung(HUSK.swipeR, raise(520));
    expect(landed[0].answer).toBe('parried');
    expect(husk.reaction?.kind).toBe('reel');
    expect(landed[0].then).toBe('sword.parry');
  });
  it('raised early only stops it', () => { expect(swung(HUSK.swipeR, raise(100)).landed[0].answer).toBe('guarded'); });
  it('does not hold against a heavy blow', () => { expect(swung(HUSK.slam, raise(100)).landed[0].answer).toBe('guardBroke'); });
  it('a dodge as it falls leaves it nothing to hit', () => {
    const { landed } = swung(HUSK.slam, (me, ms) => { if (ms >= 850 && ms < 867) begin(me, SWORD.dodgeL); });
    expect(landed.every((l) => l.answer === 'dodged')).toBe(true);
  });
});

it('a killing blow says so', () => {
  const { me, husk } = pair(1.6);
  begin(me, SWORD.light1, husk);
  expect(play(me, husk, 0.5, { law: rules(0.5) })[0].answer).toBe('killed');
  expect(husk.dead).toBe(true);
});
