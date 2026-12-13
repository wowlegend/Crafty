// encounters.js — what spawns together (encounters-siege plan Move A, W3-A N1).
//
// A row is a group: `members` in order, leader first, each a registry type with a count range. `contexts` say where a
// row may be drawn (day and night ambient, the siege, a shrine, a dungeon) and `tiers` the zone tiers it is drawn at
// (world/zoneTier.js). The numbers are a tuning knob batched for Kevin (KEVIN-REVIEW-BATCH).
//
// Two night rows are passive (night_strays, night_ox) because the night's hostile knob (`hostileBias`, today's
// siegeParams hostileChance) only selects when the night has a passive row to select against: with them the
// member-weighted hostile share at tier 0 is 0.927 / 0.942 / 0.957 for nights 1-3 against the per-type pick's 0.926 /
// 0.941 / 0.955. By day at tier 0 it is 0.611 against 0.703: near the Hearth days are calmer, with no brute, no hound
// pack and no elite. An ambient group has at most 3 members, the spike guard's limit.
import { MOB_TYPES } from '../game/mobTypes.js';

const row = (id, contexts, tiers, weight, members) => Object.freeze({
  id, contexts: Object.freeze(contexts), tiers: Object.freeze(tiers), weight,
  members: Object.freeze(members.map(([type, lo, hi = lo, elite]) => Object.freeze({
    type, count: Object.freeze([lo, hi]), ...(elite ? { elite } : {}),
  }))),
});

export const ENCOUNTERS = Object.freeze([
  row('lone_husk', ['day', 'night'], [0, 4], 1.0, [['zombie', 1]]),
  row('lone_bonepicker', ['day', 'night'], [0, 4], 0.8, [['skeleton', 1]]),
  row('lone_spider', ['day', 'night'], [0, 4], 0.8, [['spider', 1]]),
  row('lone_ember', ['day', 'night'], [0, 4], 0.6, [['emberhusk', 1]]),
  row('skitter_pair', ['day'], [0, 0], 0.6, [['skitterling', 2]]),
  row('skitter_trio', ['day', 'night'], [1, 4], 0.8, [['skitterling', 3]]),
  row('boar_herd', ['day'], [0, 4], 0.6, [['pig', 2, 3]]),
  row('ox_pair', ['day'], [0, 4], 0.4, [['cow', 2]]),
  row('settler', ['day'], [0, 4], 0.5, [['villager', 1]]),
  row('night_strays', ['night'], [0, 4], 1.6, [['pig', 1]]),
  row('night_ox', ['night'], [0, 4], 0.4, [['cow', 1]]),
  row('hound_pack', ['day'], [1, 4], 0.7, [['duskhound', 3]]),
  row('hound_pair', ['night'], [0, 0], 0.7, [['duskhound', 2]]),
  row('hound_pack_night', ['night'], [1, 4], 0.7, [['duskhound', 3]]),
  row('archer_screen', ['day', 'night'], [1, 4], 0.6, [['zombie', 1], ['skeleton', 2]]),
  row('ember_patrol', ['day', 'night'], [1, 4], 0.6, [['emberhusk', 2]]),
  row('brute_camp', ['day', 'night'], [2, 4], 0.5, [['moss_brute', 1], ['zombie', 2]]),
  row('night_brute', ['night'], [1, 4], 0.4, [['moss_brute', 1]]),
  row('siege_line', ['siege'], [0, 4], 1.0, [['zombie', 2], ['emberhusk', 1]]),
  row('siege_archers', ['siege'], [0, 4], 0.7, [['skeleton', 2]]),
  row('siege_runners', ['siege'], [0, 4], 0.7, [['skitterling', 2], ['spider', 1]]),
  row('siege_hounds', ['siege'], [1, 4], 0.6, [['duskhound', 2]]),
  row('siege_brute', ['siege'], [2, 4], 0.4, [['moss_brute', 1]]),
  row('shrine_wardens', ['shrine'], [0, 4], 1.0, [['emberhusk', 1], ['skeleton', 1]]),
  row('shrine_swarm', ['shrine'], [1, 4], 0.7, [['skitterling', 3]]),
  row('dungeon_guard', ['dungeon'], [0, 1], 1.0, [['skeleton', 1], ['zombie', 2]]),
  row('dungeon_warden', ['dungeon'], [2, 4], 1.0, [['moss_brute', 1, 1, 'ember'], ['skeleton', 2]]),
]);

/** Stat multipliers by zone tier 0..4. Tier 0 is the identity, so near-spawn play and the capture showcases are unchanged. */
const TIER_HP = Object.freeze([1, 1.15, 1.3, 1.45, 1.6]);
const TIER_DAMAGE = Object.freeze([1, 1.1, 1.2, 1.3, 1.4]);
/** An elite's multipliers on top of its tier's. XP does not scale with tier, because loot already does. */
const ELITE = Object.freeze({
  ember: Object.freeze({ hp: 1.6, damage: 1.15, xp: 2 }),
  captain: Object.freeze({ hp: 2.4, damage: 1.25, xp: 3 }),
});
/** At most this many elites live at once; past it an elite roll spawns as a normal mob. */
export const ELITE_ALIVE_CAP = 4;
const ELITE_MIN_TIER = 2;
const ELITE_CHANCE = 0.15;

const tierOf = (zoneTier) => Math.min(TIER_HP.length - 1, Math.max(0, Math.floor(Number(zoneTier) || 0)));
const isHostile = (type) => !MOB_TYPES[type].passive;
const allHostile = (r) => r.members.every((m) => isHostile(m.type));
const allPassive = (r) => r.members.every((m) => !isHostile(m.type));

/** The rows drawable in `context` at `zoneTier`; `passiveOnly` keeps the rows with no hostile member. */
export function eligibleRows({ context, zoneTier = 0, passiveOnly = false }) {
  const t = tierOf(zoneTier);
  return ENCOUNTERS.filter((r) => r.contexts.includes(context) && t >= r.tiers[0] && t <= r.tiers[1]
    && (!passiveOnly || allPassive(r)));
}

function drawRow(rows, r) {
  let total = 0;
  for (const x of rows) total += x.weight;
  let roll = r * total;
  for (const x of rows) if ((roll -= x.weight) < 0) return x;
  return rows[rows.length - 1];
}

/**
 * One group: `{ id, members: [{ type, elite? }] }`, leader first, or null when nothing in `context` fits. With
 * probability `hostileBias` the draw keeps to the all-hostile rows. An ember elite rolls from tier 2, once per group, on
 * its first hostile member; a row's own affix (the dungeon warden) also counts, and neither passes `elitesAlive` up to
 * the cap. `rng` is consumed in a fixed order (bias, row, counts, elite), so a seeded stream replays.
 */
export function pickEncounter({ context, zoneTier = 0, rng = Math.random, passiveOnly = false, hostileBias = 0, elitesAlive = 0 }) {
  let rows = eligibleRows({ context, zoneTier, passiveOnly });
  if (!rows.length) return null;
  if (!passiveOnly && hostileBias > 0 && rng() < hostileBias) {
    const hostile = rows.filter(allHostile);
    if (hostile.length) rows = hostile;
  }
  const chosen = drawRow(rows, rng());
  const members = [];
  for (const m of chosen.members) {
    const n = m.count[0] + Math.floor(rng() * (m.count[1] - m.count[0] + 1));
    for (let i = 0; i < n; i++) members.push(i === 0 && m.elite ? { type: m.type, elite: m.elite } : { type: m.type });
  }
  let free = ELITE_ALIVE_CAP - elitesAlive;
  for (const m of members) {
    if (!m.elite) continue;
    if (free > 0) free -= 1;
    else delete m.elite;
  }
  if (tierOf(zoneTier) >= ELITE_MIN_TIER && !members.some((m) => m.elite)) {
    const first = members.find((m) => isHostile(m.type));
    if (first && rng() < ELITE_CHANCE && free > 0) first.elite = 'ember';
  }
  return { id: chosen.id, members };
}

/** The expected hostile share of the members `pickEncounter` spawns in `context` at `zoneTier` under `hostileBias`.
 *  @internal the table's own tests hold it to the kid-safety band and to today's night shares. */
export function memberShare({ context, zoneTier = 0, hostileBias = 0 }) {
  const expect = (rows) => {
    const w = rows.reduce((s, r) => s + r.weight, 0);
    let all = 0;
    let hostile = 0;
    for (const r of rows) {
      for (const m of r.members) {
        const n = (r.weight / w) * ((m.count[0] + m.count[1]) / 2);
        all += n;
        if (isHostile(m.type)) hostile += n;
      }
    }
    return { all, hostile };
  };
  const rows = eligibleRows({ context, zoneTier });
  const hostileRows = rows.filter(allHostile);
  const b = hostileRows.length ? Math.min(1, Math.max(0, hostileBias)) : 0;
  const any = expect(rows);
  const only = hostileRows.length ? expect(hostileRows) : any;
  return (b * only.hostile + (1 - b) * any.hostile) / (b * only.all + (1 - b) * any.all);
}

/** A mob's health, damage and XP at `zoneTier`, with an elite's `rank` ('ember' or 'captain') on top. */
export function scaledStats(type, zoneTier = 0, rank = null) {
  const base = MOB_TYPES[type];
  const t = tierOf(zoneTier);
  const e = ELITE[rank] || { hp: 1, damage: 1, xp: 1 };
  return {
    health: Math.round(base.health * TIER_HP[t] * e.hp),
    damage: Math.round(base.damage * TIER_DAMAGE[t] * e.damage),
    xp: base.xp * e.xp,
  };
}
