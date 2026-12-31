// finds.ts: a wonder (game/wonders.ts) comes to the player with the deed it is taken from: a chest where it lies, a dragon, a lord of the dark. It is in the
// weapon that did it, and told by its own card once the fight is over (ui/hud/WonderFound.tsx). A crate holds its own (store/bag.ts openCrate).
//
// What nobody here has seen comes with the deed itself; one that only grows, with every third. A boss is a boss, and always gives.
import type { ChestKind } from '../drops/chestFind.ts';
import { bloodTonight } from '../game/bloodMoon.ts';
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { WONDERS, sourceOf, type Source, type Wonder } from '../game/wonders.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Point } from '../types/place.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { leadsWorld } from '../net/role.ts';

/** How often one that only grows is there. */
const GROWS = 1 / 3;
/** The first weapon anybody has, for whoever holds none. */
const BARE = 'Stone Sword';

/** What was won, by the card that says so (missions, the land's secrets): the card comes to whoever was there, and once. */
const TOLD: Readonly<Record<string, readonly [from: Source, always: boolean, first?: Wonder]>> = Object.freeze({
  'mission.bell.card.done': ['sea', true, 'bellringer'],
  'mission.maps.card.box': ['pirates', true, 'broadside'], 'mission.maps.card.done': ['pirates', true, 'piggybank'],
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`mission.maps.card.sail${n}`, ['pirates', false] as const])),
  'mission.giant.card.won': ['giant', true],
  'mission.tower.card.done': ['sky', false],
  'mission.cave.won': ['deep', false],
  'secret.loft.won': ['sky', true], 'secret.whale.won': ['sky', true], 'secret.isle.won': ['sky', true],
  'secret.deeps.won': ['sea', true], 'secret.grotto.won': ['sea', true], 'secret.carp.won': ['sea', true],
  'secret.skull.won': ['pirates', true],
});

/** What a chest at `at` is a chest of: the shore has what the sea gave back in iron ones and what pirates buried in gold ones, the high places what fell out of
 *  the sky. One of plain oak, and any other, holds no wonder. */
const SHORE_M = 26, HIGH_M = 32;
export function chestSource(kind: ChestKind, { x, y, z }: Point, wet = (px: number, pz: number) => surfaceBlockAt(px, pz).isWater): Source | null {
  if (kind === 'oak') return null;
  if (y > SEA_LEVEL + HIGH_M) return 'sky';
  const shore = y < SEA_LEVEL + 9 && Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).some((a) => wet(x + Math.sin(a) * SHORE_M, z + Math.cos(a) * SHORE_M));
  return shore ? (kind === 'gold' ? 'pirates' : 'sea') : null;
}

/** One from `from`, if it is there today: in the weapon in hand, and told. */
export function finds(from: Source, always = false, first?: Wonder) {
  const s = useGameStore.getState(), unseen = WONDERS.some((id) => sourceOf(id) === from && !s.wonders.known[id]);
  if (!always && !unseen && Math.random() > GROWS) return;
  const weapon = s.equipment.weapon ?? BARE, won = s.findWonder(from, weapon, first);
  if (won) emit(EVENTS.wonderWon, { ...won, weapon, from });
}

export function watchFinds() {
  const S = useGameStore.getState;
  /** What was done before there were wonders, or by whoever has another land by now, is not to be done again for one: a world remembers its giant and its dragon. */
  const owed = (s: GameState) => {
    if (!leadsWorld() || !s.gameStarted) return;
    const none = (from: Source) => !WONDERS.some((id) => sourceOf(id) === from && s.wonders.known[id]);
    if ((s.bossTier ?? 0) > 0 && none('dragon')) finds('dragon', true);
    if (Number(s.missions?.giant?.beaten) > 0 && none('giant')) finds('giant', true);
  };
  let looked = -1;
  const offs = [
    on(EVENTS.dragonSlain, () => finds('dragon', true)),
    on(EVENTS.chestOpen, (kind, at) => { const from = chestSource(kind, at); if (from) finds(from, kind === 'gold'); }),
    useGameStore.subscribe((s, was) => {
      if (s.worldLoadedAt !== was.worldLoadedAt) return;
      if (s.gameStarted && looked !== s.worldLoadedAt) { looked = s.worldLoadedAt; owed(s); }
      if (s.missionCard && s.missionCard !== was.missionCard && s.missionCard.id !== was.missionCard?.id) { const t = TOLD[s.missionCard.id]; if (t) finds(...t); }
      // A lord of the dark fell to whoever is here (night/lords/run.ts).
      const last = s.lords?.marks.at(-1);
      if (s.lords !== was.lords && was.lords && last && last.night === s.nightCount && was.lords.marks.at(-1)?.night !== last.night && !s.isDay && s.gameStarted) { finds('lord'); if (bloodTonight(s)) finds('blood', true); }
    }),
  ];
  if (S().gameStarted) { looked = S().worldLoadedAt; owed(S()); }
  return () => { for (const off of offs) off(); };
}
