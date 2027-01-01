// twins.ts: a creature that two friends fought is caught by both. A mother and her daughter wore a starlit one down together and both screamed when it
// was caught, and then it was the mother's alone ("she got it and I got nothing", playtest, 1 Jan 2027). Each page knows which creatures its own
// player struck; told that a friend caught one of them, it gives its player another of the same.
import type { Mob } from '../ecs/entity.ts';
import { alliesQuery } from '../ecs/world.ts';
import { bound } from '../game/allegiance.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { isCreature } from '../game/creatures.ts';
import { fireBindCeremony } from '../game/snareChannel.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { goesHome, roomAtHome } from '../world/squadChoices.ts';
import { adoptCreature } from '../world/squadPersistence.ts';
import type { Message, PlayerId } from './messages.ts';
import { whoText } from './names.ts';
import type { Player } from './players.ts';

/** A blow this long ago, ms, was a hand in it. */
const LATELY_MS = 60_000, MOST = 40;
interface Struck { type: string; starlit: boolean; at: Point; when: number }

interface Deps {
  host: boolean;
  /** The world is a server's, for strangers: there what one caught is theirs alone. */
  led: boolean;
  self: () => PlayerId;
  send: (to: PlayerId, msg: Message) => void;
  friends: () => Player[];
}
export function createTwins({ host, led, self, send, friends }: Deps) {
  const struck = new Map<number, Struck>();
  const say = (by: PlayerId) => {
    const s = useGameStore.getState(), f = friends().find((p) => p.id === by);
    s.addNotification?.('coop.twin', 'success', { vars: { name: f ? whoText({ name: f.name, agent: !!f.agent }, s.locale) : '' }, each: true });
  };
  /** Another of what this player fought, where it stood: to their side, or home where that is full. */
  function gives({ type, starlit, at }: Struck): boolean {
    const s = useGameStore.getState(), full = bound(alliesQuery.entities).length >= s.binds;
    if (!s.binds || (full && !roomAtHome(s))) return false;
    const first = starlit || ![...s.squad, ...s.home].some((m) => m.type === type);
    const ally = adoptCreature(useGameStore, { type, ...(starlit && { starlit }) }, at);
    if (!ally) return false;
    if (full) goesHome(useGameStore, ally); else fireBindCeremony(at);
    s.playSpatialSound?.('bind', [at.x, at.y, at.z], 1.1, 40);
    emit(EVENTS.friendNews, { kind: 'joined', type, home: full, first, starlit });
    return true;
  }
  return {
    /** This browser's player struck it, or one of their creatures one that another page runs. */
    strikes({ id, type, starlit, position: { x, y, z } }: Mob) {
      if (led || typeof id !== 'number' || !isCreature(type)) return;
      struck.delete(id); // to the end of the line
      struck.set(id, { type, starlit: !!starlit, at: { x, y, z }, when: performance.now() });
      if (struck.size > MOST) struck.delete(struck.keys().next().value!);
    },
    /** Player `by` caught `id`, which `runs` ran: this player has its twin if they had a hand in it, and the leader tells everyone else, for each page
     *  knows only its own player's blows. Whoever ran it was told already. Answers whether this player was given one. */
    went(id: Mob['id'], by: PlayerId, runs?: PlayerId): boolean {
      if (led || typeof id !== 'number') return false;
      const was = struck.get(id);
      struck.delete(id);
      if (host) for (const f of friends()) if (f.id !== by && f.id !== runs) send(f.id, { t: 'twin', id, b: by });
      if (by === self() || !was || performance.now() - was.when >= LATELY_MS || !gives(was)) return false;
      say(by);
      return true;
    },
    /** Two had the thread on it in one moment, and `by` was the first: a creature is caught by both, at their side or sent home. */
    keeps(one: { type: string } | undefined, by: PlayerId): boolean {
      if (led || !one || !isCreature(one.type)) return false;
      say(by);
      return true;
    },
  };
}
