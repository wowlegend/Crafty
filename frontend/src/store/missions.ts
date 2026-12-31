// missions.ts: the missions, and the world won. Each mission's record is by its id, saved and replaced, never changed in place. The rest is
// lent by the missions' own chunk (missions/missions.ts), null until it is in, and is not saved.
import type { RiftPowers } from '../game/relics.ts';
import type { Line } from '../i18n/i18n.ts';
import type { Fight } from '../missions/giant/moves.ts';
import type { CallStone } from '../missions/rematch.ts';
import type { ComponentType } from 'react';
import type { GameState, SetState, Slice } from './gameState.ts';

export interface MissionsFields {
  /** Each mission's own record, by its id; the mission makes it safe where it reads it. */
  missions: Record<string, Record<string, any> | undefined>;
  missionHere: string | null;
  /** `vars` fill the numbers in its words. `prize`: on a grand one, the line that says what was won with it. */
  missionCard: { id: Line; at: number; title?: Line; text?: Line; over?: Line; vars?: Record<string, string | number>; grand?: boolean; prize?: Line } | null;
  missionShot: import('../missions/shot.ts').MissionShot | null;
  /** The places the missions have mended (missions/mend/mend.ts): where a fall rises. Worked out from the missions' records, never saved. */
  havens: readonly { x: number; y: number; z: number }[];
  riftPowers: RiftPowers | null;
  /** Three powers stand before the player: the hands are out of the way. */
  riftChoosing: boolean;
  /** How many of the Rift's wave are still to come, beside those that stand. The world's: its leader writes it. */
  riftToCome: number;
  /** What an island of the Lantern Road asks now, as its leader tells the friends up there (missions/lanterns/told.ts). */
  roadTold: import('../missions/lanterns/told.ts').RoadTold | null;
  setRoadTold(told: MissionsFields['roadTold']): void;
  /** The day whose road this player walked last, and how many of its lanterns they have lit: each pays in full once a day. Saved. */
  roadPaid: import('../game/roadPaid.ts').RoadPaid | null;
  /** The stone the player stands by that calls a fallen boss back (missions/rematch.ts). */
  callStone: CallStone | null;
  missionViews: { Card: ComponentType; Told: ComponentType; Journey: ComponentType; Objective: ComponentType; Scene: ComponentType; Rift: ComponentType; Gate: ComponentType; AtTitle: ComponentType; Giant: ComponentType; SeaMap: ComponentType; /** Whether the mission the player is at has a line to say, */ open(state: GameState): boolean; /** and whether it is how to get away from it, now that it is done. */ leaving(state: GameState): boolean } | null;
  /** The giant's fight as it goes (missions/giant/moves.ts), null while it sleeps. */
  giantFight: Fight | null;
}

export const missions = (set: SetState) => ({
  missions: {},
  // The one whose ground the player is on, and the card it shows.
  missionHere: null,
  missionCard: null,
  // A filmed moment (missions/shot.ts).
  missionShot: null,
  // The places the missions have mended (missions/mend/mend.ts).
  havens: [],
  callStone: null,
  missionViews: null,
  // The Ember Rift (missions/rift/): the player's powers while a run lasts.
  riftChoosing: false,
  riftToCome: 0,
  roadTold: null,
  setRoadTold: (roadTold) => set({ roadTold }),
  roadPaid: null,
  riftPowers: null,
  // The giant's fight as it goes (missions/giant/moves.ts); a world that loads finds it asleep.
  giantFight: null,

  // The world is won: its treasure was taken (game/story.ts). One way, and saved. Whether the dragon was slain is `bossTier`'s to say.
  gameWon: false,
  markGameWon: () => set((state) => (state.gameWon ? {} : { gameWon: true })),
  // The ending is up (ui/ending/): raised by the moment that won the world, cleared by Keep exploring. An event, never saved: worked out
  // from the save it came back at every load of a won world.
  endingPending: false,
}) satisfies Slice;
