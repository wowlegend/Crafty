// roomPrize.ts — what a sealed room under the land is worth: a word to whoever digs close by one, and, when the last of
// its guardians falls (night/dungeonGuardians.ts), what its altar held, to everyone who is down there. A room gives once
// in a world: the record is one of the missions' (missions.rooms), so it is saved, and friends share it.
import type { RelicName } from '../game/relics.ts';
import type { Flat, Point, Triple } from '../types/place.ts';
import type { GameState } from '../store/gameState.ts';
import { dungeonSiteNear, DUNGEON_FLOOR_Y, DUNGEON_HALF_EXTENT, type DungeonSite } from '../world/dungeonStamp.ts';
import { zoneTier } from '../world/zoneTier.ts';
import { t, type Line } from '../i18n/i18n.ts';
import { GUARD_RADIUS_M, guardiansDue, keyOf } from './dungeonGuardians.ts';

const ALTAR_TOP_Y = DUNGEON_FLOOR_Y + 1;
const WAYS: readonly Line[] = ['compass.n', 'compass.ne', 'compass.e', 'compass.se', 'compass.s', 'compass.sw', 'compass.w', 'compass.nw'];

interface Deps {
  getState: () => GameState;
  setState: (patch: Partial<GameState>) => void;
  /** The player at this browser. */
  player: () => Point;
  /** Whether the room the hash puts there was made. */
  built: (x: number, z: number) => boolean;
  spill: (coins: number, at: Triple) => void;
  dropCrate: (at: Triple) => void;
  crateComing?: () => void;
  dropRelic: (item: RelicName, at: Triple) => void;
  pickRelic: (s: GameState, roll: number) => RelicName;
}

export function makeRoomPrize({ getState, setState, player, built, spill, dropCrate, crateComing, dropRelic, pickRelic }: Deps) {
  const record = () => (getState().missions.rooms ?? {}) as Record<string, unknown>;
  const won = (site: Pick<DungeonSite, 'cx' | 'cz'>) => record()[keyOf(site)] === true;
  const told = new Set<string>();
  let known = record();
  /** The room this player is digging toward or stands in. */
  const here = () => {
    const at = player(), site = dungeonSiteNear(at.x, at.z);
    return site && guardiansDue(at, site) && built(site.x, site.z) ? { at, site } : null;
  };
  const inside = (at: Flat, site: Flat) => Math.max(Math.abs(at.x - site.x), Math.abs(at.z - site.z)) < DUNGEON_HALF_EXTENT;
  return {
    won,
    /** Its last guardian is gone (the leader's to say). */
    win(site: DungeonSite) {
      setState({ missions: { ...getState().missions, rooms: { ...record(), [keyOf(site)]: true } } });
    },
    /** Once a second: a room behind the rock says so, once. */
    listen() {
      const near = here();
      if (!near || won(near.site) || told.has(keyOf(near.site))) return;
      const { at, site } = near;
      told.add(keyOf(site));
      crateComing?.();
      if (inside(at, site)) return;
      const eighth = Math.round(Math.atan2(site.x - at.x, at.z - site.z) / (Math.PI / 4));
      getState().addNotification?.('notice.roomNear', 'quest', { vars: { way: t(WAYS[(eighth + 8) % 8]) } });
    },
    /** The record moved, here or on the leader. */
    changed() {
      const was = known, near = here();
      known = record();
      if (!near || known === was || !won(near.site) || was[keyOf(near.site)] === true) return;
      const { x, z } = near.site, s = getState(), altar: Triple = [x, ALTAR_TOP_Y, z];
      dropCrate(altar);
      dropRelic(pickRelic(s, Math.random()), altar);
      spill(60 + 30 * zoneTier(x, z), altar);
      s.playSpatialSound?.('rune', altar, 1, GUARD_RADIUS_M * 2);
      s.addNotification?.('notice.roomWon', 'reward', { each: true });
    },
    /** Another world was loaded: what it has already given is not given again. */
    reset() { known = record(); told.clear(); },
  };
}
