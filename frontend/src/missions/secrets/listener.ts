// listener.ts: the old one under the ice. A bay of the snow country froze over with something in it (world/frozenBays.ts). Whoever walks out on its clear ice sees it go by beneath
// them, and can knock; it knocks back. A second time, and it comes to look. A third time, and it breaks the ice and stands over them. It gives a rune, once, and swims under them ever after.
import { addShake } from '../../game/cameraShakeChannel.ts';
import { worldNow } from '../../game/worldClock.ts';
import { GameMethods } from '../../GameMethods.ts';
import type { Line } from '../../i18n/i18n.ts';
import { me } from '../../net/players.ts';
import { owe } from '../../powers/book.ts';
import { riding } from '../../pets/ride.ts';
import { setStands } from '../../ship/ship.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import { bayNear, onIce } from '../../world/bayHere.ts';
import { getClimateSeed } from '../../world/climate.ts';
import { HOLE_R, ICE_FACE, type FrozenBay } from '../../world/frozenBays.ts';
import type { Shared } from './kind.ts';
import { DIVES_S, GOES_S, makeSwims, STANDS_S, type Does, type Swims } from './listenerWay.ts';

const TOLD_M = 120, COINS = 200, XP = 200;
/** How long it takes to answer, seconds, and how long before it can be called again. */
const ANSWERS_S = 1.7, RESTS_S = 3.4;
const clock = () => worldNow() / 1000;
/** How it all stands, for the picture. `hole` is how long ago the ice broke, seconds, under 0 for whole. */
export interface Listens { swims: Swims; does: Does; t: number; by: { x: number; z: number } | null; light: number; knocks: number; at: { x: number; z: number }; hole: number }

export function makeListener({ say, sound, once, away, later, push, night }: Shared) {
  let bay: FrozenBay | null = null, swims: Swims | null = null, does: Does = 'by', since = 0, knocks = 0, struck = -1e9, broke = -1e9, gave = false, at = { x: 0, z: 0 };
  const name = (b: FrozenBay) => `bay ${b.key}`, paid = (b: FrozenBay) => wasPaid(useGameStore.getState().travelGear, getClimateSeed(), name(b));
  const turnsTo = (to: Does) => { does = to; since = clock(); };
  const middle = (b: FrozenBay) => ({ x: b.x, y: ICE_FACE, z: b.z });
  const rest = () => { does = 'by'; since = clock(); knocks = 0; struck = broke = -1e9; gave = false; };
  const canKnock = () => !!bay && !paid(bay) && (does === 'by' || does === 'comes') && knocks < 3 && clock() - struck > RESTS_S && onIce(bay, me()) && !riding();
  function gives(b: FrozenBay) {
    gave = true;
    const s = useGameStore.getState(), first = !s.travelGear.bays;
    s.addCoins?.(COINS); s.grantXP?.(XP, 'Quest');
    const t = useGameStore.getState();
    useGameStore.setState({ travelGear: { ...t.travelGear, bays: (t.travelGear.bays ?? 0) + 1, paid: withPaid(t.travelGear, getClimateSeed(), name(b)) }, ...(first && { runeBook: owe(t.runeBook, t.level) }), missionCard: { id: 'secret.listener.won', at: worldNow() } });
    sound('starTaken', me(), 0.5, 60);
    later(5200, () => { say(first ? 'secret.listener.rune' : 'secret.listener.coins', { coins: COINS }); if (first) say('notice.rune', { key: 'K' }); });
  }
  return {
    near: () => bay,
    broken: () => clock() - broke < 1e6,
    /** Null once nobody is near: its view stands a frame or more longer. */
    state: (): Listens | null => {
      if (!swims) return null;
      const p = me(), t = clock(), seen = !!bay && away(p, bay) < bay.r + 6;
      return { swims, does, t: t - since, by: seen ? { x: p.x, z: p.z } : null, knocks, at, hole: t - broke < 1e6 ? t - broke : -1, light: does === 'stands' ? 1.5 : does === 'comes' || does === 'dives' ? 1.25 : t - struck < 4 ? 1.1 : night() ? 0.8 : 0.5 };
    },
    offer: (): Line | null => (canKnock() ? (knocks ? 'act.knock.again' : 'act.knock') : null),
    use() {
      if (!canKnock()) return false;
      const p = me(), n = ++knocks;
      struck = clock();
      if (n === 1) at = { x: p.x, z: p.z };
      for (let i = 0; i < 3; i++) later(i * 260, () => sound('stoneRoll', { x: p.x, y: ICE_FACE, z: p.z }, 1.9, 40));
      // It knocks back, as often, from far down.
      if (n < 3) for (let i = 0; i < 3; i++) later(ANSWERS_S * 1000 + i * 520, () => { sound('fireworkBurst', { x: p.x, y: ICE_FACE - 6, z: p.z }, 0.42, 70); addShake(0.16 + 0.1 * n); });
      if (n === 1) later(ANSWERS_S * 1000 + 1900, () => say('secret.listener.answers'));
      if (n === 2) { later(ANSWERS_S * 1000, () => { if (does === 'by') turnsTo('comes'); sound('crustCrack', p, 0.7, 60); }); later(5200, () => sound('whaleSong', { x: p.x, y: ICE_FACE - 4, z: p.z }, 0.62, 90)); }
      if (n === 3) { turnsTo('dives'); sound('crustCrack', p, 0.5, 80); sound('stoneRise', middle(bay!), 0.5, 110); }
      return true;
    },
    /** Four times a second. */
    tick() {
      const p = me(), was = bay, t = clock();
      bay = bayNear(p.x, p.z);
      if (bay !== was) { rest(); swims = bay && makeSwims(bay); setStands(bay ? [{ x: bay.x, z: bay.z, half: [bay.r + 2, bay.r + 2] }] : [], 'bay'); }
      if (!bay) return;
      const d = away(p, bay), b = bay;
      if (does === 'dives') addShake(0.3);
      if (does === 'dives' && t - since > DIVES_S) {
        broke = t; turnsTo('stands'); at = { x: b.x, z: b.z };
        sound('roar', middle(b), 0.42, 140); sound('fireworkBurst', middle(b), 0.55, 140); sound('splash', middle(b), 0.5, 90); addShake(0.9);
        GameMethods.scatter?.splash(b.x, ICE_FACE, b.z, 12); GameMethods.scatter?.surge(b.x, ICE_FACE, b.z, 26);
        // Whoever stands on what breaks is thrown clear of it.
        if (d < HOLE_R + 2.5) { const l = d || 1; push({ x: ((p.x - b.x) / l || 1) * 9, y: 7, z: ((p.z - b.z) / l) * 9 }); }
      }
      if (does === 'stands' && t - since > 4.6 && !gave && d < b.r + 12) gives(b);
      if (does === 'stands' && t - since > STANDS_S) { turnsTo('goes'); sound('whaleSong', middle(b), 0.8, 140); later(1500, () => { sound('splash', middle(b), 0.45, 90); GameMethods.scatter?.splash(b.x, SEA_SPLASH, b.z, 10); }); }
      if (does === 'goes' && t - since > GOES_S) { turnsTo('by'); if (!gave && !paid(b)) { knocks = 0; struck = -1e9; } } // whoever ran for the shore can call it again
      // Who walks off is not waited for.
      if (does === 'comes' && (d > b.r + 14 || t - struck > 60)) rest();
      if (paid(b) || useGameStore.getState().isAlive === false) return;
      if (d < TOLD_M && once('bay seen')) say('secret.listener.seen');
      if (onIce(b, p) && once(name(b))) say('secret.listener.hint');
    },
    reset() { rest(); bay = null; swims = null; },
  };
}
const SEA_SPLASH = ICE_FACE - 0.9;
export type Listener = ReturnType<typeof makeListener>;
