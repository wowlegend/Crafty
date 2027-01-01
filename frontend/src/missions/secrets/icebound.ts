// icebound.ts: the ship in the face of the wave that never fell (ship/caught.ts). Her lamps are still lit, and only ice holds her. Three fires from a hero's hand melt her
// free: she comes out of the wave over their head, goes up over its crest and is gone into the sky, and what she leaves them is the sail that catches light:
// with it their own ship goes up into the air (ship/sail.ts). Whoever is there with them sees it and has it too.
import { Vector3 } from 'three';
import { busy, film } from '../shot.ts';
import { GameMethods } from '../../GameMethods.ts';
import { EVENTS, emit, on } from '../../game/eventBus.ts';
import { leaderNow, worldNow } from '../../game/worldClock.ts';
import { act, leadsWorld, onAct, worldHears } from '../../net/role.ts';
import { me } from '../../net/players.ts';
import type { Cast } from '../../powers/elements.ts';
import { show } from '../../powers/stage.ts';
import { berthIn, caught, lasts, setsOff, type Flight } from '../../ship/caught.ts';
import { onOwnBall } from '../../ship/gun.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { wasPaid, withPaid } from '../../travel/gear.ts';
import type { Point } from '../../types/place.ts';
import { getClimateSeed, surfaceBlockAt } from '../../world/climate.ts';
import { fromWave, type Wave } from '../../world/standingWave.ts';
import { waveHere } from '../../world/standingWaveHere.ts';
import { aimedAt, type Shared } from './kind.ts';

/** What it is called among what has paid a player (travel/gear.ts). */
const NAME = 'icebound wave';
/** From how far she is told of to whoever looks at her; heard; what holds her hinted at, and said outright, twice, to whoever has been about her so long, seconds. They need not
 *  look at her for it: a father and his boy climbed the ice under her keel for a quarter of an hour, with her over their heads and out of the picture, and were told nothing. */
const SEEN_M = 260, HEARD_M = 170, HINT_M = 110, HINT_S = 7, SLOW_S = 24, AGAIN_S = 90, BELL_S = 13;
/** How far a fire carries to her (powers/spells.ts) and how long it is on its way for each metre, ms; and how near to her middle that must pass: she is some thirty long, and the ice
 *  melts round whatever burns on it. */
const REACH_M = 62, MS_A_METRE = 33, WIDE_M = 17;
/** A fire that goes past her no further off than this was for the ice she hangs in, and whoever threw it is told that she is what it is for. */
const BESIDE_M = 48;
/** From how far whoever is with them has a hand in it. */
const WITH_M = 190;
const FIRES = 3, COINS = 150, XP = 200;
const clock = () => worldNow() / 1000;

export function makeIcebound({ say, sound, once, away, later }: Shared) {
  let led = 0, rang = 0, about = 0;
  let of: Wave | null = null, her: Vector3 | null = null;
  let way: Flight | null = null;
  const land = (x: number, z: number) => surfaceBlockAt(x, z).surfaceY;
  const gear = () => useGameStore.getState().travelGear, free = () => wasPaid(gear(), getClimateSeed(), NAME);
  /** Where she lies, or null: no wave in this world, or she is gone. */
  function lies(): Vector3 | null {
    const w = waveHere();
    if (w !== of) { of = w; her = w && berthIn(w).at; }
    return her && !free() ? her : null;
  }
  const sparks = (at: Point, colour: string, n: number) => useGameStore.getState().triggerGPUSparks?.({ x: at.x, y: at.y, z: at.z }, colour, n);

  /** The `n`th fire has met her ice. */
  function melts(n: number) {
    const at = lies(), p = me(), w = waveHere();
    if (!at || !w || caught.flight || away(p, at) > WITH_M) return;
    caught.melt = n; caught.struckAt = clock();
    sound('freezeShatter', at, 0.5 + 0.12 * n, 200);
    // Out of the ice on the side one sees her from, all along her.
    const { turn } = berthIn(w), out = (x: number, y: number, z: number) => new Vector3(x, y, z).applyQuaternion(turn).add(at);
    sparks(out(0, 4, 0), '#FFC45A', 40);
    show('burst', 'fire', out(0, 5, 3), 620, 9); show('flash', 'fire', out(0, 6, 3), 240, 7);
    for (const z of [-10, 0, 10]) { show('shards', 'frost', out(z > 0 ? 4 : -4, 2.5, z), 1100, 7); show('steam', 'water', out(0, 3, z), 3600, 5); }
    if (n < FIRES) {
      say(n === 1 ? 'secret.icebound.1' : 'secret.icebound.2');
      // Her way is looked for between two fires: it asks the land a thousand times and more.
      if (n === FIRES - 1) later(400, () => { const to = waveHere(); way = to && setsOff(to, me(), 0, land); });
      return;
    }
    // Hers from now on, whatever becomes of this page in the minute that she takes.
    const s = useGameStore.getState(), first = !s.travelGear.skysail;
    const f = caught.flight = way ?? setsOff(w, p, clock(), land), follow = () => f.out.at;
    f.since = clock(); way = null;
    useGameStore.setState({ travelGear: { ...s.travelGear, skysail: true, paid: withPaid(s.travelGear, getClimateSeed(), NAME) } });
    s.addCoins(COINS); s.grantXP(XP, 'Quest');
    s.triggerCameraShake?.(0.6);
    const eye = (a: number, y: number, b: number) => { const [x, h, z] = fromWave(w, [a, y, b]); return { x, y: h, z }; };
    if (!busy(useGameStore.getState())) film([
      { from: eye(-36, 5, 36), to: eye(-33, 4, 44), look: at, follow, ms: 5400 },
      { from: f.watch, to: { ...f.watch, y: f.watch.y + 1.5 }, look: at, follow, ms: 7600 },
      { from: eye(2, 70, -30), to: eye(-3, 71, -33), look: at, follow, ms: 9700 },
    ]);
    for (const ms of [1500, 2150, 2800]) later(ms, () => sound('shipBell', at, 0.8, 260));
    later(1500, () => { sound('freezeShatter', at, 0.38, 260); sparks(at, '#FFC45A', 90); for (const z of [-12, -4, 4, 12]) { show('shards', 'frost', out(0, 2, z), 1500, 12); show('steam', 'water', out(0, 2, z), 4800, 7); } s.triggerCameraShake?.(0.8); });
    later(6400, () => sound('shipHorn', f.out.at, 0.8, 260));
    later(16_200, () => sound('shipBell', f.out.at, 0.9, 300));
    later(22_000, () => useGameStore.setState({ missionCard: { id: 'secret.icebound.won', at: worldNow() } }));
    later(29_500, () => { if (first) say('secret.icebound.sail'); else say('secret.icebound.again', { coins: COINS }); });
  }
  onAct('secrets.melt', (_args, by) => {
    const w = waveHere();
    if (!w || away(by, w) > WITH_M + 120) return;
    led = (led % FIRES) + 1;
    emit(EVENTS.iceMelts, led);
  });
  on(EVENTS.iceMelts, melts);
  /** A ball of their own ship's gun, over her or past her to where it came down: the first thing a captain thinks of, and it does nothing. */
  onOwnBall((down) => {
    const at = lies(), from = GameMethods.ship?.hull();
    if (!at || !from || caught.flight || caught.melt || away(from, at) > WITH_M) return;
    const dx = down.x - from.x, dz = down.z - from.z, long = Math.hypot(dx, dz) || 1, t = ((at.x - from.x) * dx + (at.z - from.z) * dz) / long;
    if (t > 0 && Math.abs((at.x - from.x) * dz - (at.z - from.z) * dx) / long < BESIDE_M / 2 && once('icebound gun')) say('secret.icebound.gun');
  });

  return {
    lies,
    /** This player threw fire at her, or something else. */
    cast(el: Cast, from: Point, dir: Point) {
      const at = lies();
      if (!at || caught.flight) return;
      const far = Math.hypot(at.x - from.x, at.y - from.y, at.z - from.z);
      if (!aimedAt(at, from, dir, SEEN_M, WIDE_M)) {
        if (el === 'fire' && !caught.melt && aimedAt(at, from, dir, HINT_M, BESIDE_M) && once(far > REACH_M ? 'icebound far' : 'icebound beside')) say(far > REACH_M ? 'secret.icebound.far' : 'secret.icebound.beside');
        return;
      }
      if (far > REACH_M) { if (once('icebound far')) say('secret.icebound.far'); return; }
      if (el !== 'fire') { if (once(`icebound ${el}`)) say(el === 'frost' ? 'secret.icebound.frost' : 'secret.icebound.cold'); return; }
      later(Math.min(1650, Math.max(0, far - 5) * MS_A_METRE), () => {
        if (worldHears('missions')) act('secrets.melt'); else melts(Math.min(FIRES, caught.melt + 1));
      });
    },
    /** Four times a second. */
    tick() {
      if (caught.flight && clock() - caught.flight.since > lasts(caught.flight)) { caught.flight = null; caught.melt = 0; }
      const at = lies();
      caught.gone = free();
      if (!at || caught.flight || useGameStore.getState().isAlive === false) return;
      const p = me(), d = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z), eye = useGameStore.getState().gameCamera?.matrixWorld.elements;
      if (d < HEARD_M && Math.floor(leaderNow() / 1000 / BELL_S) !== rang) { rang = Math.floor(leaderNow() / 1000 / BELL_S); sound('shipBell', at, 0.62, HEARD_M); }
      const looks = d < SEEN_M && !!eye && -(eye[8]! * (at.x - p.x) + eye[9]! * (at.y - p.y) + eye[10]! * (at.z - p.z)) / d > 0.9;
      if (d < HINT_M && !caught.melt) about += 0.25;
      if ((looks || about > HINT_S) && once('icebound seen')) { about = 0; say('secret.icebound.seen'); return; }
      if (d > HINT_M || caught.melt) return;
      if (about > HINT_S && once('icebound hint')) say('secret.icebound.hint');
      if (about > SLOW_S && once('icebound slow')) say('secret.icebound.slow');
      if (about > AGAIN_S && once('icebound slow again')) say('secret.icebound.slow');
    },
    reset() { led = about = 0; way = null; of = her = null; Object.assign(caught, { melt: 0, struckAt: -Infinity, flight: null, gone: false }); if (leadsWorld()) caught.gone = free(); },
  };
}
export type Icebound = ReturnType<typeof makeIcebound>;
