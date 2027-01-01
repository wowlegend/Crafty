// places.ts: what stands on the map of the land (LandMapPage.tsx), of what this player knows: home, where the road leads, what they have mended and lit, and at the
// edge of what they have seen the light of a thing they have not. The old light runs under home, every mended place and every lit shrine, and carries whoever
// asks to another of them (missions/mend/ring.ts).
import { GameMethods } from '../../GameMethods.ts';
import { shrinePoint } from '../../game/frontier.ts';
import { getStance } from '../../game/combatStance.ts';
import { lairTold, settled } from '../../game/road.ts';
import { CELL_M, HALF_M, nearlySeen, placeSeen, type Seen } from '../../game/seenLand.ts';
import { lightRunsHome } from '../../game/fireOut.ts';
import { isCalm } from '../../game/vitality.ts';
import { worldNow } from '../../game/worldClock.ts';
import type { Line } from '../../i18n/i18n.ts';
import { WON } from '../../missions/caves/record.ts';
import { worldHears } from '../../net/company.ts';
import { riding } from '../../pets/ride.ts';
import { seaHere } from '../../sea/seaHere.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Flat } from '../../types/place.ts';
import { blightHeartSite } from '../../world/blightHeart.ts';
import { FIELD_M, caveIn, cavesKnown, homeCaves } from '../../world/caves/where.ts';
import { climateNoise } from '../../world/climate.ts';
import { isle } from '../../world/islebackHere.ts';
import { CHUNK_SIZE } from '../../world/chunkLayout.ts';
import { landmarkAt } from '../../world/shrines.ts';
import { waveHere } from '../../world/standingWaveHere.ts';
import { followed } from '../following.ts';

export interface Place extends Flat {
  id: string;
  kind: 'home' | 'goal' | 'mended' | 'lit' | 'dark' | 'cave' | 'lair' | 'ship' | 'wave' | 'whale' | 'road';
  name: Line;
  /** What the card says of it, where that is not its kind's own line. */
  what?: Line;
  /** The light carries there: what ring.go is asked for. */
  way?: string;
  /** Out in the unseen: only its light shows. */
  hidden?: boolean;
}

/** The shrines still dark in what has been seen, or just past its edge. Looked for once as the page opens: it asks every chunk of it. */
export function darkShrines(seen: Seen, lit: readonly string[] | undefined): Place[] {
  if (!worldHears('night.holdShrine')) return [];
  const out: Place[] = [], n = CELL_M / CHUNK_SIZE, from = -HALF_M / CHUNK_SIZE;
  for (let cx = from; cx < -from; cx++) for (let cz = from; cz < -from; cz++) {
    // Most of the land is unseen: whole cells of it are passed over by their first chunk.
    const at = { x: (cx + 0.5) * CHUNK_SIZE, z: (cz + 0.5) * CHUNK_SIZE };
    if (!nearlySeen(seen, at)) { cz += n - 1 - ((((cz - from) % n) + n) % n); continue; }
    const site = landmarkAt(cx, cz), id = `${cx}_${cz}`;
    if (site?.type === 0 && !lit?.includes(id)) out.push({ id: `dark:${id}`, kind: 'dark', name: placeSeen(seen, at) ? 'map.dark' : 'map.unknown', what: placeSeen(seen, at) ? undefined : 'map.unknown.what', hidden: !placeSeen(seen, at), x: site.worldX, z: site.worldZ });
  }
  return out;
}

/** The caves in sight, and those they have been in. A square of the land not looked over on this visit is looked over by the land's worker first, one at a time. */
function cavesSeen(s: GameState, seen: Seen): Place[] {
  const noise = climateNoise(), been = s.missions?.caves ?? {}, out = new Map((GameMethods.mission?.caves.near() ?? []).filter((c) => placeSeen(seen, c.mouth)).map((c) => [c.id, c.mouth]));
  for (const id of Object.keys(been)) {
    if (out.has(id)) continue;
    const [i, j] = id.split(',').map(Number), c = id.startsWith('home') ? homeCaves(noise).find((h) => h.id === id) : cavesKnown(noise, (i + 0.5) * FIELD_M, (j + 0.5) * FIELD_M, -90) ? caveIn(noise, i, j) : null;
    if (c) out.set(id, c.mouth);
  }
  return [...out].map(([id, { x, z }]) => ({ id: `cave:${id}`, kind: 'cave', name: 'map.cave', what: been[id] === WON ? 'map.cave.won' : undefined, x, z }));
}

export function placesNow(s: GameState, seen: Seen, dark: readonly Place[]): Place[] {
  const { mission } = GameMethods, out: Place[] = [{ id: 'home', kind: 'home', name: 'map.home', x: 0, z: 0, way: 'home' }], far = settled(s);
  for (const { id, x, z } of mission?.mend.places() ?? []) if (s.missions?.[id]?.done === true) out.push({ id: `mended:${id}`, kind: 'mended', name: `mission.${id}.title` as Line, x, z, way: id });
  for (const key of s.litShrines ?? []) { const at = shrinePoint(key); if (at) out.push({ id: `lit:${key}`, kind: 'lit', name: 'map.lit', ...at, way: key }); }
  if (far) {
    out.push(...dark);
    out.push(...cavesSeen(s, seen));
  }
  if (lairTold(s)) out.push({ id: 'lair', kind: 'lair', name: 'map.lair', what: s.bossDefeated ? 'map.lair.won' : s.bossActive ? 'map.lair.up' : undefined, ...flat(blightHeartSite()) });
  const berth = seaHere().cove.berth, sails = worldHears('ship'); // in strangers' worlds she only lies at her dock
  // Until she has left her berth she is found there: by the dock, once that has been seen.
  if (!sails) { if (placeSeen(seen, berth)) out.push({ id: 'ship', kind: 'ship', name: 'map.ship.old', what: 'map.ship.old.what', x: berth.x, z: berth.z }); }
  else if (s.ship) out.push({ id: 'ship', kind: 'ship', name: 'map.ship', ...(s.ship.up ? { x: s.ship.up[0]!, z: s.ship.up[2]! } : flat(s.ship)) });
  else if (placeSeen(seen, berth)) out.push({ id: 'ship', kind: 'ship', name: 'map.ship', what: 'map.ship.berth', x: berth.x, z: berth.z });
  const wave = waveHere();
  if (wave) out.push(placeSeen(seen, wave) ? { id: 'wave', kind: 'wave', name: 'map.wave', x: wave.x, z: wave.z } : { id: 'wave', kind: 'wave', name: 'map.unknown', what: 'map.unknown.what', hidden: true, x: wave.x, z: wave.z });
  if (isle.way && isle.pose.here > 0.2) out.push({ id: 'whale', kind: 'whale', name: 'secret.isle.won', x: isle.place.x, z: isle.place.z });
  const up = mission?.lantern?.();
  if (up) out.push({ id: 'road', kind: 'road', name: 'mission.lanterns.title', what: up.others ? 'map.road.lit' : 'map.road.new', x: up.x, z: up.z });
  // Where the road leads, seen or not. A shrine it leads to is on the map already.
  const to = followed(s, s.playerPosition ?? { x: 0, z: 0 }, {}), road = mission?.road?.();
  if (to && (to.kind === 'mission' || to.kind === 'tale')) out.push({ id: 'goal', kind: 'goal', name: road && to.kind === 'mission' ? `mission.${road.id}.title` as Line : 'map.goal', x: to.x, z: to.z, hidden: !placeSeen(seen, to) });
  return out;
}
const flat = ({ x, z }: Flat): Flat => ({ x, z });

/** Why the light carries nobody now, or null when it does. Home it carries them also while the fire is under attack, and to a friend's side
 *  (`way` 'friend', net/session.ts goTo). */
export function heldBack(s: GameState, way: string): Line | null {
  if (way !== 'home' && !worldHears('missions')) return 'map.no.now'; // in a world of strangers one may stand at the foot of a pit
  if (s.lightCarried) return 'map.no.light';
  if (way === 'home' && !lightRunsHome(s)) return 'map.no.out';
  if (s.missions?.pup?.pet && !s.missions.pup.done) return 'map.no.pup'; // its story ends with the ride
  if (s.coach || s.journey || s.isAlive === false || !GameMethods.mission) return 'map.no.now';
  if (way === 'friend' && s.beastFormActive) return 'map.no.now';
  if (riding() || s.shipState === 'wheel' || s.shipState === 'gun') return 'map.no.riding';
  if (s.bossActive || s.giantFight || s.riftPowers || !isCalm(getStance(), s.lastHurtAt, worldNow())) return 'map.no.fight';
  return s.siege && !s.siege.broken && way !== 'home' && way !== 'friend' ? 'map.no.siege' : null;
}
export const carriedTo = (way: string): boolean => GameMethods.mission?.ring.go(way) ?? false;
