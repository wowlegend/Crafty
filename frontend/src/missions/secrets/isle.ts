// isle.ts: what is up there. The Isleback (world/isleback.ts) carries a piece of the broken land with a wood, a pond, a gold tree and somebody's house. From its back
// whoever rides it sees a thread of light stand over every place that still keeps its secret, and jumps where they like: whoever has been up there comes down softly.
import { BODY_OVER_FEET_M, EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { playerFight } from '../../fight/playerFight.ts';
import { me } from '../../net/players.ts';
import { deeds } from '../../game/playerDeeds.ts';
import { eyeOf } from '../../render/playerEye.ts';
import { owe } from '../../powers/book.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { Flat } from '../../types/place.ts';
import { Vector3 } from 'three';
import { fromIsle, isle, onIsle, toIsle } from '../../world/islebackHere.ts';
import { HOME } from '../../world/islebackShape.ts';
import { getClimateSeed } from '../../world/climate.ts';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import { nearestShrine } from '../../world/shrines.ts';
import { falls } from '../../world/torrents.ts';
import type { Deck } from '../types.ts';
import { OPEN, type Shared } from './kind.ts';
import { takesUp } from './isleGate.ts';
import { statuesNear } from './statues.ts';

/** The gold tree and the door of the house, in its own space, and how near one has to stand. */
const TREE = { x: -8.5, z: 13, near: 4.6 }, DOOR = { x: HOME.x + 1.1 * Math.cos(HOME.turn) + 3.6 * Math.sin(HOME.turn), z: HOME.z + 3.6 * Math.cos(HOME.turn) - 1.1 * Math.sin(HOME.turn), near: 2.8 };
/** How far off a thread is seen to stand, metres, how many there are at the most, and how often they are looked for, seconds. */
const SEES_M = 950, MANY = 16, LOOKS_S = 2.5;
const COINS = 60, XP = 80, FIRST_XP = 150;
/** How long they come down softly after it, seconds, and how fast, m/s. */
const DOWN_S = 45, SOFT = 8;
/** What is behind the door the first time they knock, the second, and after that. */
const DOORS = ['secret.isle.door.1', 'secret.isle.door.2', 'secret.isle.door.3'] as const satisfies readonly Line[];
const clock = () => worldNow() / 1000;
const _v = new Vector3();

export function makeIsle({ say, sound, once, away, found, later }: Shared, kinds: readonly LandmarkKind[]) {
  let on = false, off = -1e9, looked = -1e9, threads: readonly Flat[] = [], visit = 0, knocked = 0, told = 0;
  /** What still keeps its secret, the nearest first. */
  function hidden(p: Flat): Flat[] {
    const st = useGameStore.getState(), lit = new Set(st.litShrines ?? []), out: Flat[] = statuesNear(p, SEES_M, kinds).filter((s) => found(s.key) < OPEN);
    const dark = nearestShrine(p.x, p.z, 24, (key) => lit.has(key));
    if (dark) out.push({ x: dark.worldX, z: dark.worldZ });
    if (!st.travelGear.leaps) for (const f of falls.values()) { const foot = f.strands[0]!.at(-1)!; if (away(p, foot) < SEES_M) out.push(foot); }
    return out.sort((a, b) => away(p, a) - away(p, b)).slice(0, MANY).map(({ x, z }) => ({ x, z }));
  }
  const by = (at: { x: number; z: number; near: number }) => { if (!on) return false; toIsle(me(), _v); return Math.hypot(_v.x - at.x, _v.z - at.z) < at.near; };
  const now = () => isle.way?.visit.at ?? 0;
  /** Whether `what` of this visit has paid already, also before the page was opened again; and that it has now. */
  const paid = (what: string) => wasPaid(useGameStore.getState().travelGear, getClimateSeed(), `${what} ${now()}`);
  const pays = (what: string) => useGameStore.setState(({ travelGear }) => ({ travelGear: { ...travelGear, paid: withPaid(travelGear, getClimateSeed(), `${what} ${now()}`) } }));
  function come() {
    if (visit === now()) return;
    visit = now();
    if (paid('isle')) { say('secret.isle.threads'); return; }
    pays('isle');
    const s = useGameStore.getState(), n = (s.travelGear.isle ?? 0) + 1;
    useGameStore.setState({ travelGear: { ...s.travelGear, isle: n }, ...(n === 1 && { runeBook: owe(s.runeBook, s.level), missionCard: { id: 'secret.isle.won', at: worldNow() } }) });
    s.grantXP?.(n === 1 ? FIRST_XP : XP, 'Quest');
    say('secret.isle.threads');
    if (n === 1) later(9000, () => { say('secret.isle.rune'); say('notice.rune', { key: 'K' }); });
  }
  const yaw = () => Math.atan2(-isle.pose.heads.x, -isle.pose.heads.y);
  /** It swims as fast as a horse runs: friends draw whoever is up there by their place on it, or they would slide and run where they stand. */
  const deck: Deck = {
    deckPlace() {
      const p = me();
      if (!on || !onIsle(p)) return null;
      toIsle({ x: p.x, y: p.y - EYE_HEIGHT_M - BODY_OVER_FEET_M, z: p.z }, _v);
      const cam = useGameStore.getState().gameCamera;
      return { x: _v.x, y: _v.y, z: _v.z, yaw: playerFight.facing(cam ? eyeOf(cam).rotation.y : 0) - yaw(), on: 'isle' };
    },
    onShip: fromIsle,
    hull: () => ({ yaw: yaw(), rudder: 0 }),
    turn: isle.lies,
  };
  return {
    /** Itself, as what carries players; null while it is not in the sky. */
    deck: () => (isle.way ? deck : null),
    /** Whether this player is up there. */
    on: () => on,
    /** Where the threads of light stand: a new list when it changes. */
    threads: () => threads,
    tick() {
      const p = me(), st = useGameStore.getState(), was = on;
      on = st.isAlive !== false && onIsle(p) && (was || deeds.grounded);
      if (on) {
        off = clock();
        if (!was) come();
        if (clock() - looked > LOOKS_S) { looked = clock(); threads = hidden(p); }
        const { way, t } = isle;
        if (way && t > way.visit.lets - 4 && told !== way.visit.at) { told = way.visit.at; say('secret.isle.goes'); }
      } else {
        if (was) sound('swing', p, 0.6, 30);
        if (threads.length && clock() - off > 6) threads = [];
        if (clock() - off > 3 && deeds.grounded) off = -1e9;
        // Seen from the square: something leaps in the water that comes down there.
        if (isle.way?.visit.stops && isle.t > -14 && isle.t < 30 && Math.hypot(p.x, p.z) < 70 && takesUp(st) && once('isle over')) say('secret.isle.seen');
      }
    },
    offer: (): Line | null => (by(TREE) && !paid('gold tree') ? 'secret.isle.tree' : by(DOOR) && knocked !== now() ? 'secret.isle.door' : null),
    use(): boolean {
      const s = useGameStore.getState(), p = me();
      if (by(TREE) && !paid('gold tree')) {
        pays('gold tree');
        s.addCoins?.(COINS);
        useGameStore.setState({ playerHealth: s.maxHealth ?? s.playerHealth, mana: s.maxMana ?? s.mana });
        sound('starTaken', p, 0.8, 40);
        say('secret.isle.shaken', { coins: COINS });
        return true;
      }
      if (!by(DOOR) || knocked === now()) return false;
      knocked = now();
      sound('crustCrack', p, 1.5, 20);
      s.addNotification?.(DOORS[Math.min(DOORS.length, s.travelGear.isle ?? 1) - 1]!, 'info', { each: true }); // at once: other news waits its turn, and this answered a player who was falling already
      return true;
    },
    soft: () => (!on && clock() - off < DOWN_S ? SOFT : Infinity),
    reset() { on = false; off = looked = -1e9; threads = []; visit = knocked = told = 0; },
  };
}
export type Isle = ReturnType<typeof makeIsle>;
