import { afterEach, expect, it } from 'vitest';
import { forgetInvites, inviteIn, invited, isInvite } from './invites.ts';

afterEach(forgetInvites);

it('asks somebody new to one new thing at a time, and leaves who knows their way alone', () => {
  const fresh = { level: 4 }, old = { level: 14 };
  expect(inviteIn(fresh, 1000)).toBe(0);
  invited(1000);
  expect(inviteIn(fresh, 2000)).toBeGreaterThan(20_000);
  expect(inviteIn(old, 2000)).toBe(0);
  expect(inviteIn(fresh, 1000 + 60_000)).toBe(0);
  expect([isInvite('little.come'), isInvite('notice.blood.lord'), isInvite(undefined)]).toEqual([true, false, false]);
});
