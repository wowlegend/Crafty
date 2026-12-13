// groupPlacement.js — the world's mobs arrive in groups (W3-A N2/N3, encounters-siege plan Move B).
//
// The ambient refill and the boot ring hand an anchor to `place`, which draws a group from the encounter table
// (night/encounters.js) and stands its members within SPREAD_M of the anchor, leader first, through the spawn door
// (systems/spawnMob.js), which still holds the budget, the cap and the ward. A group too big for what is left of this
// tick's budget waits whole for the next tick rather than arriving in pieces; one too big for the free slots under the
// cap is cut to fit, leader kept. An anchor inside a lit light's ward draws from the passive rows only, since the door
// would refuse every hostile there. The creature roster's own pick comes first, by the lands of the column. Members
// wear their zone tier's health and damage, and an elite its affix.
import { pickEncounter, scaledStats } from './encounters.js';
import { siegeParams } from '../game/dayNight.js';
import { zoneTier } from '../world/zoneTier.js';
import { litLights, isWarded } from '../game/lights.js';

const SPREAD_M = 3;
const TRIES = 3;

/** A group cut to `free` slots, leader kept; a group that fits is returned as it is. */
export function fitToCap(members, free) {
  return members.length <= free ? members : members.slice(0, Math.max(0, free));
}

/**
 * @param {object} deps
 * @param {() => object} deps.getState the store's state
 * @param {(x: number, z: number, type: string, y: null, opts: object) => (number|null)} deps.spawn the door
 * @param {() => Iterable<object>} deps.mobs the live mobs
 * @param {() => number} [deps.rng]
 */
export function makeGroupPlacer({ getState, spawn, mobs, rng = Math.random }) {
  let pending = null;
  let serial = 0;

  const elitesAlive = () => {
    let n = 0;
    for (const e of mobs()) if (e.health > 0 && e.elite) n++;
    return n;
  };

  const draw = (x, z, warded) => {
    const s = getState();
    const tier = zoneTier(x, z);
    return pickEncounter({
      context: s.isDay ? 'day' : 'night', zoneTier: tier, rng, passiveOnly: warded,
      hostileBias: s.isDay ? 0 : siegeParams(s.nightCount, tier).hostileChance, elitesAlive: elitesAlive(),
    });
  };

  /** Stand one member near (ax, az); its entity, or null when no ground took it. */
  const stand = (ax, az, member, source, group, tier, first) => {
    for (let k = 0; k < TRIES; k++) {
      const at = first && k === 0 ? [ax, az] : [ax + (rng() * 2 - 1) * SPREAD_M, az + (rng() * 2 - 1) * SPREAD_M];
      let added = null;
      const id = spawn(at[0], at[1], member.type, null, {
        source, group, tag: member.elite ? { elite: member.elite } : undefined, onAdd: (m) => { added = m; },
      });
      if (id == null || !added) continue;
      const stats = scaledStats(member.type, tier, member.elite);
      added.health = stats.health;
      added.maxHealth = stats.health;
      added.damage = stats.damage;
      return added;
    }
    return null;
  };

  /**
   * Place a group at the anchor (x, z) for `source` ('ambient' or 'boot'): at most `tickLeft` members, never more than
   * `capFree`. Returns how many stood, or null when none did (the anchor's ground refused the leader, or the group waits
   * for the next tick).
   */
  function place(x, z, { source, tickLeft = Infinity, capFree = Infinity }) {
    // The creature roster keeps its own pick, by the lands of the column, ahead of the table: alone, as before.
    if (!pending && tickLeft >= 1 && capFree >= 1
      && spawn(x, z, null, null, { source, group: 'creature', creatureOnly: true }) != null) return 1;
    const warded = isWarded(x, z, litLights(getState()));
    // A waiting group stands at the next anchor outside a ward; inside one, the anchor draws its own passives.
    const group = pending && !warded ? pending : draw(x, z, warded);
    if (!group) return null;
    const members = fitToCap(group.members, capFree);
    if (!members.length) return null;
    if (members.length > tickLeft) {
      pending = group;
      return null;
    }
    if (group === pending) pending = null;
    serial += 1;
    const tag = `${group.id}#${serial}`;
    const tier = zoneTier(x, z);
    let n = 0;
    for (const m of members) {
      if (stand(x, z, m, source, tag, tier, n === 0)) n += 1;
      else if (n === 0) return null; // no leader, no group
    }
    return n;
  }

  return { place };
}
