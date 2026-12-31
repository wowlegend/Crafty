// mobMoves.ts: what each monster can do in a fight, as numbers. The mind that plays them is game/mobBrain.ts.
//
// A move is a promise to the player: a tell (`windup`), a blow that goes where the tell said, and a time after it when the
// monster is open (`rest`). How a kind fights is which moves it has, how far off it waits between them (`hold`) and how it
// comes back (`run`). Distances are metres across the ground, times ms of world time.

/** Whose turns a move takes. The turns are few, so a crowd attacks one or two at a time and the rest wait round the player. */
export type Pool = 'melee' | 'swarm' | 'ranged';

export interface Move {
  /**
   * swing: a blow at arm's reach, where it stands. dash: its body thrown along a line, hurting whom it meets.
   * slam: the ground round it. shoot, lob: from afar. hop: away, and harmless.
   */
  how: 'swing' | 'dash' | 'slam' | 'shoot' | 'lob' | 'hop';
  /** It begins with the player this far off, from and to. */
  from: number;
  to: number;
  windup: number;
  rest: number;
  /** From the end of the rest to its next move of any kind. */
  cool: number;
  /** And to this same move, for the ones that would tire if they came each time. */
  again?: number;
  /** Times the monster's own damage. */
  hurt?: number;
  /** A swing's arm, half the width a dash sweeps, the radius of a slam or a lob. */
  reach?: number;
  /** A dash's or a hop's metres a second; a lob's time in the air is `air`. */
  speed?: number;
  air?: number;
  /** A dash runs this far past the player, or stops short of them where it is less than nothing; a lob's fire burns this long. */
  past?: number;
  burnMs?: number;
  /** How high a leap goes. */
  lift?: number;
  /** Aimed when the tell begins, with a lane on the ground to say where: for what is too big to dodge late. */
  lane?: boolean;
  /** How much of the player's own motion, through the tell and the flight, it aims ahead by, 0 to 1. */
  lead?: number;
  weight?: number;
  /** A second blow that may follow at once, and how often. */
  then?: readonly [move: string, chance: number];
}

export interface Kind {
  pool: Pool;
  /** How far off it waits for a turn, or for an archer how far off it stays. */
  hold: number;
  /** How fast it goes round the player while it waits, radians a second. */
  sway: number;
  /** Times its own speed: from afar, and near. The player's pace in a fight is measured by the near one (combatStance.ts):
   *  their own speed times it, 3 m/s at the least or they are outwalked, 6 at the most or the player is outpaced. */
  run: number;
  near: number;
  moves: Readonly<Record<string, Move>>;
}

// Its times are its recordings' own (motion/packs/mob-husk, scripts/art/motion/moves/husk.py): a swipe or two, both fists
// from overhead, and a falling grab.
const HUSK: Kind = {
  pool: 'melee', hold: 3.6, sway: 0.35, run: 3.1, near: 1.5,
  moves: {
    swing: { how: 'swing', from: 0, to: 2.1, reach: 2.45, windup: 540, rest: 480, cool: 600, weight: 3, then: ['swing', 0.4] },
    slam: { how: 'swing', from: 0, to: 2.1, reach: 2.8, windup: 880, rest: 800, cool: 600, again: 4500, hurt: 1.7, weight: 1.4 },
    lunge: { how: 'dash', from: 2.6, to: 5.4, reach: 1.2, speed: 13, past: -0.5, windup: 700, rest: 800, cool: 700, again: 2600, hurt: 1.2, lead: 0.65, weight: 4 },
  },
};

export const KINDS: Readonly<Record<string, Kind>> = {
  zombie: HUSK,

  // Fire first, from where a sword does not reach, then the fists.
  emberhusk: {
    pool: 'melee', hold: 6.5, sway: 0.3, run: 2.8, near: 1.5,
    moves: {
      lob: { how: 'lob', from: 4.5, to: 15, reach: 2.3, air: 950, burnMs: 3200, windup: 700, rest: 500, cool: 1200, again: 5200, lead: 0.4, weight: 3 },
      swing: { how: 'swing', from: 0, to: 2.2, reach: 2.6, windup: 530, rest: 440, cool: 800, then: ['swing', 0.55] },
    },
  },

  // The kneeling knight (missions/secrets/knight.ts), with a sword as long as he is: each move is named for the recording it is
  // drawn by. He circles behind his guard, and is open for as long as each blow takes him to gather up again.
  sworn: {
    pool: 'melee', hold: 3.5, sway: 0.5, run: 2.2, near: 1.8,
    moves: {
      light1: { how: 'swing', from: 0, to: 2.7, reach: 3.1, windup: 620, rest: 750, cool: 450, weight: 3, then: ['light2', 0.6] },
      light2: { how: 'swing', from: 0, to: 3.2, reach: 3.2, windup: 420, rest: 950, cool: 650, weight: 0.2 },
      heavy: { how: 'swing', from: 0, to: 2.9, reach: 3.5, windup: 960, rest: 1250, cool: 700, again: 5200, hurt: 1.7, weight: 1.6 },
      dash: { how: 'dash', from: 3.4, to: 8, reach: 1.3, speed: 15, past: 0.3, windup: 700, rest: 1000, cool: 700, again: 3400, hurt: 1.3, lead: 0.7, weight: 3 },
    },
  },

  // Holds its distance and shoots; a player who closes gets one hop's grace and then an arrow at arm's length.
  skeleton: {
    pool: 'ranged', hold: 10, sway: 0.4, run: 2.6, near: 1.7,
    moves: {
      shoot: { how: 'shoot', from: 0, to: 17, windup: 680, rest: 260, cool: 1000, lead: 0.55 },
      hop: { how: 'hop', from: 0, to: 3.8, speed: 15, past: 6, lift: 0.7, windup: 130, rest: 120, cool: 150, again: 4200, weight: 6 },
    },
  },

  // In and out: a leap that lands a fang's length short of where the player stood (it is two metres across), then back beyond reach.
  spider: {
    pool: 'melee', hold: 6, sway: 0.8, run: 3, near: 2,
    moves: {
      leap: { how: 'dash', from: 3, to: 8, reach: 1.5, speed: 15, past: -1.05, lift: 1.5, windup: 480, rest: 420, cool: 1100, hurt: 1.3, lead: 0.8, weight: 3 },
      bite: { how: 'swing', from: 0, to: 2, reach: 2.3, windup: 340, rest: 260, cool: 700 },
    },
  },

  // Little ones, and many: quick bites from every side at once.
  skitterling: {
    pool: 'swarm', hold: 2.9, sway: 1.1, run: 2.6, near: 1.55,
    moves: {
      nip: { how: 'dash', from: 1.4, to: 3.6, reach: 0.85, speed: 11, past: 0.9, lift: 0.5, windup: 320, rest: 280, cool: 800, lead: 0.3, weight: 2 },
      bite: { how: 'swing', from: 0, to: 1.6, reach: 2, windup: 280, rest: 240, cool: 700 },
    },
  },

  // Round and round, then straight through, and its fellow from the other side a moment after.
  duskhound: {
    pool: 'melee', hold: 7, sway: 1.15, run: 3.3, near: 1.85,
    moves: {
      rush: { how: 'dash', from: 3.6, to: 9.5, reach: 1.15, speed: 19, past: 5, windup: 430, rest: 260, cool: 1100, lead: 0.45, weight: 3 },
      bite: { how: 'swing', from: 0, to: 2.1, reach: 2.5, windup: 330, rest: 300, cool: 700 },
    },
  },

  // Slow, and the ground belongs to it: a slam to leave or jump, a charge to step out of.
  moss_brute: {
    pool: 'melee', hold: 3.8, sway: 0.15, run: 3.2, near: 2.5,
    moves: {
      slam: { how: 'slam', from: 0, to: 4.2, reach: 4.6, windup: 980, rest: 950, cool: 700, again: 2600, hurt: 1.1, weight: 2 },
      back: { how: 'swing', from: 0, to: 3, reach: 3.4, windup: 680, rest: 500, cool: 700, hurt: 0.8 },
      charge: { how: 'dash', from: 6, to: 15, reach: 1.6, speed: 15, past: 5, lane: true, windup: 850, rest: 1500, cool: 600, again: 6500, hurt: 1.3, weight: 4 },
    },
  },

  // The giant round a heart of ore (missions/caves/caves.ts): one arm and then the other, both fists into the ground, and a run down the
  // length of its hall. Each move is named for its recording; it is open for as long as it takes to stand up out of the last two.
  oreheart: {
    pool: 'melee', hold: 4.2, sway: 0.12, run: 2.6, near: 2.3,
    moves: {
      swipeR: { how: 'swing', from: 0, to: 2.9, reach: 3.5, windup: 720, rest: 620, cool: 500, weight: 2.4, then: ['swipeL', 0.6] },
      swipeL: { how: 'swing', from: 0, to: 3.2, reach: 3.5, windup: 560, rest: 900, cool: 650, weight: 0.3 },
      slam: { how: 'slam', from: 0, to: 4.6, reach: 4.8, windup: 980, rest: 1300, cool: 700, again: 3000, hurt: 1.3, weight: 2 },
      charge: { how: 'dash', from: 5.5, to: 13, reach: 1.7, speed: 14, past: 3.5, lane: true, windup: 900, rest: 1600, cool: 600, again: 6000, hurt: 1.3, weight: 4 },
    },
  },

  // The great ones of the roster (game/creatureRoster.ts), roused, or leading a night (night/lords): each a horn, a paw and the ground under it.
  calderox: {
    pool: 'melee', hold: 5, sway: 0.25, run: 3, near: 1.6,
    moves: {
      charge: { how: 'dash', from: 5, to: 15, reach: 1.5, speed: 16, past: 5.5, lane: true, windup: 820, rest: 1300, cool: 600, again: 5200, hurt: 1.35, weight: 4 },
      gore: { how: 'swing', from: 0, to: 2.6, reach: 3, windup: 600, rest: 560, cool: 700, weight: 2, then: ['gore', 0.35] },
      stamp: { how: 'slam', from: 0, to: 3.8, reach: 4.2, windup: 920, rest: 900, cool: 700, again: 3600, hurt: 1.1, weight: 1.6 },
    },
  },
  pyrehorn: {
    pool: 'melee', hold: 5.5, sway: 0.3, run: 2.9, near: 1.6,
    moves: {
      cast: { how: 'lob', from: 4.5, to: 16, reach: 2.4, air: 950, burnMs: 2800, windup: 720, rest: 500, cool: 900, again: 4600, lead: 0.45, weight: 3 },
      ram: { how: 'dash', from: 4, to: 11, reach: 1.4, speed: 16, past: 3.5, lane: true, windup: 760, rest: 1100, cool: 600, again: 4200, hurt: 1.25, weight: 3 },
      hook: { how: 'swing', from: 0, to: 2.6, reach: 3, windup: 560, rest: 520, cool: 700, then: ['hook', 0.45] },
    },
  },
  geodolith: {
    pool: 'melee', hold: 4.2, sway: 0.12, run: 3.1, near: 1.7,
    moves: {
      quake: { how: 'slam', from: 0, to: 4.6, reach: 5, windup: 1000, rest: 1050, cool: 700, again: 2800, hurt: 1.2, weight: 2 },
      swat: { how: 'swing', from: 0, to: 2.8, reach: 3.2, windup: 680, rest: 560, cool: 650, hurt: 0.9, weight: 2 },
      roll: { how: 'dash', from: 5.5, to: 14, reach: 1.7, speed: 14, past: 4.5, lane: true, windup: 900, rest: 1500, cool: 600, again: 6000, hurt: 1.3, weight: 4 },
    },
  },
  // The two that sit among chests (drops/chestFind.ts): at arm's length one snaps, and stands with its teeth shut on nothing for a moment; from further off it
  // jumps with its mouth open. The vault does it with all its weight.
  lockjaw: {
    pool: 'melee', hold: 4.2, sway: 0.7, run: 2.6, near: 1.8,
    moves: {
      snap: { how: 'swing', from: 0, to: 2.2, reach: 2.6, windup: 460, rest: 720, cool: 500, weight: 3, then: ['snap', 0.35] },
      pounce: { how: 'dash', from: 2.8, to: 8.5, reach: 1.25, speed: 14, past: 0.3, lift: 1.7, windup: 620, rest: 950, cool: 700, again: 2800, hurt: 1.3, lead: 0.8, weight: 3 },
    },
  },
  vaultmaw: {
    pool: 'melee', hold: 4.8, sway: 0.25, run: 3, near: 1.7,
    moves: {
      gulp: { how: 'swing', from: 0, to: 2.8, reach: 3.3, windup: 640, rest: 820, cool: 600, weight: 3, then: ['gulp', 0.35] },
      drop: { how: 'dash', from: 4, to: 11, reach: 1.7, speed: 13, past: 0, lift: 2.6, lane: true, windup: 860, rest: 1300, cool: 700, again: 4200, hurt: 1.35, lead: 0.4, weight: 3 },
      stamp: { how: 'slam', from: 0, to: 4, reach: 4.4, windup: 940, rest: 950, cool: 700, again: 3800, hurt: 1.1, weight: 1.6 },
    },
  },
  glacimane: {
    pool: 'melee', hold: 6.5, sway: 0.95, run: 3.2, near: 1.9,
    moves: {
      pounce: { how: 'dash', from: 3.6, to: 10, reach: 1.35, speed: 18, past: 1.5, lift: 1.4, windup: 520, rest: 520, cool: 900, hurt: 1.2, lead: 0.6, weight: 3 },
      rake: { how: 'swing', from: 0, to: 2.4, reach: 2.8, windup: 420, rest: 360, cool: 650, then: ['rake', 0.55] },
      roar: { how: 'slam', from: 0, to: 4.4, reach: 4.8, windup: 900, rest: 800, cool: 800, again: 6500, hurt: 0.9, weight: 1.2 },
    },
  },
};

/** What a creature nobody has designed fights like. */
const PLAIN: Kind = { ...HUSK, moves: { swing: { how: 'swing', from: 0, to: 2.2, reach: 2.5, windup: 460, rest: 400, cool: 900 } } };

export const kindOf = (type: string): Kind => KINDS[type] ?? PLAIN;

/** Whether the move it has begun only takes it away: a tell of nothing to come. */
export const hops = (m: { type?: string; act?: string }) => kindOf(m.type ?? '').moves[m.act ?? '']?.how === 'hop';

/** As far off as every blow of its arms still begins from, and no nearer than two bodies need to be told apart. */
export const armsLength = (kind: Kind) => Math.min(1.7, ...Object.values(kind.moves).filter((m) => m.how === 'swing').map((m) => m.to - 0.15));

export const poolOf = (kind: Kind, move: Move): Pool | null => (
  move.how === 'hop' ? null : move.how === 'shoot' || move.how === 'lob' ? 'ranged' : kind.pool);
