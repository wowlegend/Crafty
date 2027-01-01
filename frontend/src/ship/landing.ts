// landing.ts: where she comes to for whoever calls her from a shore (ship.ts): her berth when that is at hand, else the nearest water that holds her (anchorage.ts).
import { me } from '../net/players.ts';
import { seaHere } from '../sea/seaHere.ts';
import type { Flat } from '../types/place.ts';
import { bayNear } from '../world/bayHere.ts';
import { lawHere } from '../world/climate.ts';
import { grottoNear } from '../world/grottoHere.ts';
import { anchorage } from './anchorage.ts';
import type { Stand } from './ship.ts';

export interface Berth { x: number; z: number; yaw: number }
/** How long somebody has stood still before it is looked for, ms; and how far they go before it is looked for again, metres, where there was one and where there was none. */
const STILL_MS = 400, KNOWN_M = 6, VAIN_M = 16;

export function makeLandings(waters: { depth(x: number, z: number): number }, berth: () => Berth, setStands: (list: readonly Stand[], who: string) => void) {
  const sought = { x: Infinity, z: 0, land: null as unknown, yes: false };
  let looking = false;
  function at(p: Flat): Berth | null {
    const home = berth();
    if (Math.hypot(home.x - p.x, home.z - p.z) < 80) return home;
    looking = true;
    try { return anchorage(p, waters); } finally { looking = false; }
  }
  return {
    looking: () => looking,
    at,
    /** Whether there is one by `p`, who has stood there for `still` ms. In vain it takes thousands of looks at the land, so it is not asked of every step; and where all the water is
     *  ice there is none. */
    near(p: Flat, still: number) {
      const land = seaHere(), known = sought.land === land && Math.hypot(p.x - sought.x, p.z - sought.z) < (sought.yes ? KNOWN_M : VAIN_M);
      if (!known && (still < STILL_MS || lawHere() === 'winter')) return false;
      if (!known) Object.assign(sought, { x: p.x, z: p.z, land, yes: at(p) !== null });
      return sought.yes;
    },
    /** The one for whoever calls her, the leader's to say. The frozen bays and the grottos are kept out of her way where this page's own player is (setStands), and here where that one is. */
    forCaller(p: Flat): Berth | null {
      const i = me(), bay = bayNear(p.x, p.z), rock = grottoNear(p.x, p.z);
      setStands([...bay ? [{ x: bay.x, z: bay.z, half: [bay.r + 2, bay.r + 2] as const }] : [], ...rock ? [{ x: rock.x, z: rock.z, half: [14.5, 14.5] as const }] : []], 'caller');
      bayNear(i.x, i.z); grottoNear(i.x, i.z); // both remember where they were last asked of
      try { return at(p); } finally { setStands([], 'caller'); }
    },
  };
}
