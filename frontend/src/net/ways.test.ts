// What a friend rides and throws, from one player's session to another's through the host's: heard once a change, taken away when it is over, told
// again to whoever comes later, and nothing believed that makes no sense.
import { beforeEach, expect, it } from 'vitest';
import { dismount, mount, rideEye } from '../pets/ride.ts';
import { createPartySync } from './partySync.ts';
import type { Message, PlayerId } from './messages.ts';
import type { Way, WayName } from './ways.ts';

/** A host and two friends, as net/play.ts ties them: what one says goes to the host, and it passes that on. */
function table() {
  const seen: Record<PlayerId, Partial<Record<string, Way | null>>> = { 0: {}, 1: {}, 2: {} }, said: Message[] = [];
  const sit = (me: PlayerId) => createPartySync({
    host: me === 0, mends: () => false,
    tell: (msg, but) => { said.push(msg); if (me !== 0) at[0].on(me, msg); else for (const id of [1, 2]) if (id !== but) at[id].on(0, msg); },
    goes: (who: PlayerId, k: WayName, a: Way | null) => { seen[me][`${who}:${k}`] = a; },
  });
  const at: Record<PlayerId, ReturnType<typeof sit>> = { 0: sit(0), 1: sit(1), 2: sit(2) };
  return { at, seen, said };
}

beforeEach(() => dismount());

it('a friend up in the saddle is seen there by everybody, is told of again to a late comer, and is seen off it', () => {
  const { at, seen, said } = table();
  mount('mother', 1.5);
  for (let i = 0; i < 200; i++) rideEye(1 / 60);
  at[1].tick(1000, 0.1);
  const [kind, lift, heading] = seen[2]['1:ride']!;
  expect([kind, lift, heading, seen[0]['1:ride']]).toEqual([0, 235, 150, [0, 235, 150]]);
  const spoke = said.length;
  for (let t = 1100; t < 3000; t += 100) at[1].tick(t, 0.1);
  expect(said.length, 'nothing has changed').toBe(spoke);
  seen[2] = {}; // somebody else sits down in that place
  at[1].again();
  at[1].tick(3100, 0.1);
  expect(seen[2]['1:ride']).toEqual([0, 235, 150]);
  // They get off in the same moment that somebody else comes in.
  at[1].again();
  dismount();
  at[1].tick(3300, 0.1);
  expect([seen[0]['1:ride'], seen[2]['1:ride']]).toEqual([null, null]);
});

it('a way that makes no sense is none, and one nobody knows is not passed on', () => {
  const { at, seen } = table();
  for (const a of [['x'], [], [NaN], [1.5], Array(40).fill(1), { length: 3 }, 'abc', [1e12]]) {
    seen[0]['1:hook'] = [1];
    at[0].on(1, { t: 'way', k: 'hook', a } as never);
    expect(seen[0]['1:hook'], JSON.stringify(a)).toBe(null);
  }
  for (const k of ['__proto__', 'constructor', 'other', 3, null]) at[0].on(1, { t: 'way', k, a: [1] } as never);
  expect(Object.keys(seen[2])).toEqual(['1:hook']);
});

it('a creature that carries a friend is drawn under them, and not where it was last told of', async () => {
  const { MOB_TYPES } = await import('../game/mobTypes.ts'), { registerCreatureTypes } = await import('../game/creatures.ts'), { ecs } = await import('../ecs/world.ts');
  registerCreatureTypes();
  expect(MOB_TYPES).toHaveProperty('pyrehorn');
  let under: { type: string; x: number; y: number; z: number } | null = null;
  const page = createPartySync({ host: false, mends: () => false, tell: () => {}, goes: () => {}, under: (id) => (id === 3 ? under : null) });
  page.on(0, { t: 'pack', i: 3, a: [['pyrehorn', [40, 50, 10], 0, 0, 1], ['pyrehorn', [10, 50, 10], 0, 0, 1], ['rimelet', [12, 50, 10], 0, 0, 1]] } as never);
  page.tick(100, 0.016);
  const [other, horse, small] = ecs.entities.filter((e) => String(e.id).startsWith('friend_3_'));
  under = { type: 'pyrehorn', x: 14, y: 51, z: 9 };
  page.tick(116, 0.016);
  expect(horse?.position).toMatchObject({ x: 14, y: 51, z: 9 });
  expect(other?.position?.x, 'another of its kind stays where it is').toBeCloseTo(40, 3);
  expect(small?.position?.x).toBeCloseTo(12, 3);
  page.stop();
});
