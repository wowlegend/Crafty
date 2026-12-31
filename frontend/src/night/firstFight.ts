// firstFight.js: a new player's first minute, as a fight that builds. One husk comes at them over the cold brazier; what
// burns in it leaps to the fire when it falls and lights the Hearth (night/kindle.js: the roar, and the ember to use it);
// a pack comes over the ridge to be roared at; then a brute, and the brute drops a weapon crate.
//
// Stepped four times a second on the world clock by night/night.js, and only by the browser that leads the world. It runs
// for a Hearth that was cold when the night's chunk came in, once; a page left halfway takes it up again at the pack.
import type { EntityId, Mob } from '../ecs/entity.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat, Point, Triple } from '../types/place.ts';
import { HEARTH_BRAZIER } from '../world/homeAnchor.js';
import { blockingSurfaceUp } from '../input/inputLive.ts';
import { MOB_TYPES } from '../game/mobTypes.ts';
import { ROAR_COST } from '../game/ember.js';
import { CRATE } from '../game/crates.ts';
import type { Line } from '../i18n/i18n.ts';

/** What comes over the ridge once the fire is lit, in this order, one each PACK_GAP_MS. */
export const PACK = Object.freeze(['zombie', 'skitterling', 'skitterling', 'zombie', 'skitterling', 'emberhusk', 'zombie', 'skitterling']);
const HUSK_AFTER_MS = 900;
const HUSK_M = 9;
/** The spark's flight from what fell to the brazier. */
export const SPARK_MS = 850;
const PACK_AFTER_MS = 2600;
const PACK_GAP_MS = 350;
const RIDGE_M = 21;
/** Further than this from what was sent, the player has walked out of the fight. */
const SIGHT_M = 45;
/** The brute comes when this few of the pack are left, or this long after the last of them came. */
const PACK_LEFT = 1;
const BRUTE_BY_MS = 30000;
const BRUTE_AFTER_MS = 1200;
/** How long the line says what has come before it says what to do about it. */
const NAMED_MS = 3000;
/** A crate left behind went in the bag: its page comes up by itself once nothing stands this near. */
const QUIET_M = 14;
/** No further from the player than this does the brute leave its crate. */
const LANDS_M = 5;
/** The turns tried from straight ahead when the ground there takes nobody, radians. */
const TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2, Math.PI];

type Stage = 'husk' | 'pack' | 'brute' | 'crate' | 'after' | 'done';
interface FirstFightDeps {
  getState: () => GameState;
  /** Whether the game runs under the player's hand. */
  playing: () => boolean;
  /** The world clock, ms. */
  now: () => number;
  /** Where the player stands and the way they look, on the ground. */
  player: () => Point & { dx: number; dz: number };
  mobs: () => readonly Mob[];
  /** Lights the Hearth. */
  kindle: () => void;
  /** Leaves its crate in the world, and says where that lies now. */
  drop: (at: Triple) => void;
  crate: () => Flat | null;
  /** The player stands at it, and it takes no blow, since somebody is still after them. */
  waits: () => boolean;
  /** Writes in the save that the fight's crate is still to be won, or that it is had. */
  owe: (crate: boolean) => void;
  /** What to do now, for the line under the compass (ui/hud/Way.jsx); null once the fight has no more to teach. */
  coach: (line: Line | null, at: { x: number; z: number; foe: boolean } | null) => void;
  /** Lets a big one be felt and heard as it comes. */
  reveal: (foe: Mob) => void;
}

export function makeFirstFight({ getState, playing, now, player, mobs, kindle, drop, crate, waits, owe, coach, reveal }: FirstFightDeps) {
  const met = getState();
  let stage: Stage = met.hearthLit === false ? 'husk' : !met.crates?.first ? 'done' : (met.inventory?.blocks?.[CRATE] ?? 0) > 0 ? 'crate' : 'pack';
  let at: number | null = null; // when this stage began, set at its first step
  let spark: (Point & { to: number; since: number }) | null = null; // the husk's fire on its way to the brazier
  let bodies: EntityId[] = [];
  let next = 0;
  let roared = false; // they have been the dragon: its flame is lit again soon, and is no longer what to do
  let cameAt = -Infinity; // when the brute did
  let marked: EntityId | null = null; // the one the compass holds, till it falls

  const go = (to: Stage) => {
    stage = to; at = null; bodies = [];
    if (to === 'pack' || to === 'after') owe(to === 'pack');
  };
  const alive = () => { const ids = new Set(bodies); return mobs().filter((e) => ids.has(e.id) && e.health > 0); };
  /** Whether what was sent still stands, within `far` metres of the player. */
  const about = (far: number) => { const p = player(); return mobs().some((e) => bodies.includes(e.id) && Math.hypot(e.position.x - p.x, e.position.z - p.z) < far); };
  /** The world drops a monster left a hundred metres behind (systems/SpawnerSystem.tsx): another comes once the player is back by the fire. */
  const comesAgain = () => { const p = player(); return !about(Infinity) && Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z) < RIDGE_M; };

  /** One of `type`, `far` metres off and `turn` from the way the player looks, already after them. Its id, or null. */
  const send = (type: string, far: number, turn: number, tag?: Partial<Mob>) => {
    const p = player();
    for (const more of TURNS) {
      const a = Math.atan2(p.dz, p.dx) + turn + more;
      const id = getState().spawnMob?.(p.x + Math.cos(a) * far, p.z + Math.sin(a) * far, type, null, { source: 'kindle', group: 'kindle#1', tag: { isAggro: true, ...tag } });
      if (id != null) return id;
    }
    return null;
  };

  const steps: Record<Exclude<Stage, 'done'>, (t: number) => void> = {
    husk(t) {
      if (getState().hearthLit !== false) { go('pack'); return; } // lit by hand (input/talk.ts)
      if (spark) {
        const u = Math.min(1, (now() - spark.since) / SPARK_MS);
        if (u < 1) return;
        spark = null;
        go('pack');
        kindle();
        return;
      }
      if (t < HUSK_AFTER_MS || (bodies.length && !comesAgain())) return;
      const id = send('zombie', HUSK_M, 0, { health: 80, maxHealth: 80 });
      if (id != null) bodies = [id];
    },
    pack(t) {
      if (t < PACK_AFTER_MS + next * PACK_GAP_MS) return;
      if (next < PACK.length) {
        // A fan across the way they look, so the first roar meets a line and not a queue.
        const id = send(PACK[next], RIDGE_M + (next % 3) * 2, ((next * 5) % PACK.length / (PACK.length - 1) - 0.5) * 1.3);
        if (id != null) bodies.push(id);
        next += 1;
        return;
      }
      if (alive().length > PACK_LEFT && t < PACK_AFTER_MS + next * PACK_GAP_MS + BRUTE_BY_MS) return;
      go('brute');
    },
    brute(t) {
      if (t < BRUTE_AFTER_MS) return;
      if (next !== -1 || comesAgain()) {
        // Big to look at and slow to read, and it hits like a husk: nobody loses to the monster that shows them what a brute is.
        const id = send('moss_brute', RIDGE_M, 0, { damage: MOB_TYPES.zombie.damage });
        if (id == null) return;
        next = -1;
        bodies = [id];
        cameAt = now();
        const brute = mobs().find((e) => e.id === id);
        if (brute) reveal(brute);
      }
    },
    crate() {
      const s = getState();
      if (!((s.inventory?.blocks?.[CRATE] ?? 0) > 0)) { if (s.crates.opened > 0) go('after'); return; }
      const p = player();
      if (blockingSurfaceUp(s) || mobs().some((e) => !e.passive && !e.isAlly && e.health > 0 && Math.hypot(e.position.x - p.x, e.position.z - p.z) < QUIET_M)) return;
      go('after');
      s.setShowCrates(true);
    },
    after(t) {
      if (getState().showCrates) at = now();
      else if (t > 600) go('done');
    },
  };

  /** One thing at a time, and the thing that is next. */
  const advice = (): Line | null => {
    const s = getState();
    if ((stage === 'husk' || stage === 'brute') && bodies.length && !spark && !about(SIGHT_M)) return null;
    if (stage === 'husk') return spark ? 'coach.light' : 'coach.husk';
    if (s.beastFormActive) roared = true;
    if (stage === 'pack') return s.beastFormActive ? 'coach.beast' : !roared && (s.ember ?? 0) >= ROAR_COST ? 'coach.roar' : 'coach.pack';
    if (stage === 'brute') return !bodies.length || now() - cameAt < NAMED_MS ? 'coach.brute.name' : 'coach.brute';
    return stage === 'crate' && !s.inventory?.blocks?.[CRATE] ? waits() ? 'coach.pack' : 'coach.crate' : null;
  };

  const shown = { x: 0, z: 0, foe: true };
  /** What the line is about: the nearest of what was sent, or what it dropped. */
  const where = () => {
    const lay = stage === 'crate' ? crate() : null;
    if (stage === 'crate') return lay && Object.assign(shown, { x: lay.x, z: lay.z, foe: false });
    const p = player(), far = (e: Mob) => Math.hypot(e.position.x - p.x, e.position.z - p.z), left = alive();
    const near = left.find((e) => e.id === marked) ?? left.sort((a, b) => far(a) - far(b))[0];
    marked = near?.id ?? null;
    return near ? Object.assign(shown, { x: near.position.x, z: near.position.z, foe: true }) : null;
  };

  return {
    stage: () => stage,
    /** Where the husk's fire is now, for whoever draws it, or null. */
    sparkAt(): Triple | null {
      if (!spark) return null;
      const u = Math.min(1, (now() - spark.since) / SPARK_MS), k = u * u * (3 - 2 * u);
      return [
        spark.x + (HEARTH_BRAZIER.x - spark.x) * k,
        spark.y + (spark.to - spark.y) * k + Math.sin(Math.PI * u) * 2.2,
        spark.z + (HEARTH_BRAZIER.z - spark.z) * k,
      ];
    },
    tick() {
      if (stage === 'done' || !playing()) return;
      at ??= now();
      steps[stage](now() - at);
      const line = advice();
      coach(line, line && where());
    },
    /** A monster fell at `pos` ([x, y, z]); `entity` is it. */
    fell(entity: Pick<Mob, 'id' | 'passive'>, pos: Triple) {
      if (stage === 'husk' && !entity.passive && !spark && getState().hearthLit === false) {
        spark = { x: pos[0], y: pos[1] + 1, z: pos[2], to: pos[1] + 1.4, since: now() };
      } else if (stage === 'brute' && bodies.includes(entity.id)) {
        // Slain from afar, by a dragon's breath: what it dropped lands on the way there, and in sight.
        const p = player(), dx = pos[0] - p.x, dz = pos[2] - p.z, k = Math.min(1, LANDS_M / (Math.hypot(dx, dz) || 1));
        drop([p.x + dx * k, k < 1 ? Math.max(p.y, pos[1]) : pos[1], p.z + dz * k]);
        go('crate');
      }
    },
  };
}
