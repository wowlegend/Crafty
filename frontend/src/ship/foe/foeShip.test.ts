import { afterEach, expect, it } from 'vitest';
import { makeFoeShip } from './foeShip.ts';
import { mapsSite } from '../../missions/maps/where.ts';
import { placesOf } from '../../missions/maps/places.ts';
import { sharedVessels } from '../../net/vessels.ts';
import { setNetRole } from '../../net/role.ts';
import { setFriends } from '../../net/players.ts';
import { clearPlayerPoint, setPlayerPoint } from '../../game/playerPoint.js';

const reef = placesOf(mapsSite()).isle('reef');
let clock = 1000;
/** The ghost ship as one page has her. */
function page() {
  const heard: string[] = [];
  const ghost = makeFoeShip({ ways: { vessel: 'ghost', called: () => 'her', whole: () => 5, shots: () => 3, rest: () => 5, damage: () => 9, voices: { howl: 'ghostHowl', hurt: 'ghostHurt', sink: 'ghostSink' } }, getState: () => ({ playSpatialSound: (name: string) => { heard.push(name); } }) as never, now: () => clock, ship: () => null, reef: () => reef, blows: () => 0, blow() {} });
  return { ghost, heard, vessel: sharedVessels().get('ghost')! };
}
afterEach(() => { setNetRole('solo'); setFriends([]); clearPlayerPoint(); });

it('a friend who sails up to her with the host at home hears her howl and is in the duel; the host, far off, is not', () => {
  const host = page(), friend = page();
  setPlayerPoint({ x: reef.x + 5000, y: 60, z: reef.z });
  const bait = { id: 1, self: false, x: reef.x, y: 29, z: reef.z, alive: true };
  setFriends([bait]);
  host.ghost.step(0.02);
  const h = host.ghost.hull, out = Math.hypot(h.x - reef.x, h.z - reef.z);
  Object.assign(bait, { x: h.x + ((h.x - reef.x) / out) * 60, z: h.z + ((h.z - reef.z) / out) * 60 });
  for (let i = 0; i < 20; i++) { clock += 20; host.ghost.step(0.02); }
  const pose = host.vessel.read();
  expect(pose, 'SETUP: she sails').not.toBeNull();
  expect([host.ghost.fighting(), host.heard.includes('ghostHowl')]).toEqual([false, false]);

  setNetRole('guest', () => true);
  setPlayerPoint(bait);
  friend.vessel.put(pose, 0);
  for (let i = 0; i < 5; i++) { clock += 20; friend.ghost.step(0.02); }
  expect([friend.ghost.fighting(), friend.heard.filter((n) => n === 'ghostHowl')]).toEqual([true, ['ghostHowl']]);
  expect(clock - friend.ghost.metAt(), 'just now, for the card that explains her').toBeLessThan(200);
});
