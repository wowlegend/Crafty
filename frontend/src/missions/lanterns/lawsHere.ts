// lawsHere.ts: the laws of a day (laws.ts) as they come to pass on an island. The world's leader strikes the places and wakes the fallen, for everybody on it; what a
// player's own blow, kill or wound comes to is each page's own.
import { lightning, show } from '../../arms/armsWorld.ts';
import { stagger } from '../../arms/strike.ts';
import type { VoiceName } from '../../audio/voiceNames.ts';
import type { Mob } from '../../ecs/entity.ts';
import { castHazard } from '../../game/mobHazards.ts';
import { GameMethods } from '../../GameMethods.ts';
import { fling, hang, isLoose } from '../../powers/bodies.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Point } from '../../types/place.ts';
import { BOLT, BURST, FELT, FLING_MPS, GOLD, LIFT, THIRST_HEALS, TWICE, type RoadLaw, type Strike } from './laws.ts';

interface Deps {
  now(): number;
  getState(): GameState;
  /** The monsters of the island, and the feet of who is on it. */
  foes(): readonly Mob[];
  feet(): readonly Point[];
  /** The most health the frailest of them has. */
  health(): number;
  /** Whether there is ground of the island under a place. */
  ground(p: Point): boolean;
  /** One gets up where it fell. */
  rises(e: Pick<Mob, 'type'>, at: Point, health: number): number | null;
  sound(name: VoiceName, p: Point, rate?: number, reach?: number): void;
}
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
interface Due extends Point { readonly at: number; readonly s: Strike; readonly bolt: boolean; readonly then?: (() => void) | undefined }

export function makeLawsHere({ now, getState, foes, feet, health, ground, rises, sound }: Deps) {
  let struck: Due[] = [], fallen: { type: string; at: Point; due: number; health: number }[] = [], boltAt = 0, turn = 0, hurtAt: number | null = null, lost = 0;
  const again = new Set<Mob['id']>(), felt = new Map<Mob['id'], { health: number; at: number }>();
  /** A ring on the ground, and what stands in it when it closes is hurt: a player by the hazard (game/mobHazards.ts), a monster by this. */
  function marks(p: Point, s: Strike, bolt: boolean, then?: () => void) {
    if (!castHazard({ kind: 'slam', x: p.x, y: p.y, z: p.z, r: s.r, warnMs: s.ms, damage: Math.round(health() * s.player) })) return;
    struck.push({ x: p.x, y: p.y, z: p.z, at: now() + s.ms, s, bolt, then });
  }
  function lands(d: Due) {
    if (d.bolt) { lightning({ x: d.x, y: d.y + 26, z: d.z }, d, 2.2, 340); sound('zap', d, 0.7, 70); } else { show('nova', 420, { x: d.x, y: d.y + 0.2, z: d.z, r: d.s.r }); sound('riftFall', d, 1.5, 50); }
    for (const e of foes()) {
      if (Math.hypot(e.position.x - d.x, e.position.z - d.z) > d.s.r + 0.5 || Math.abs(e.position.y - d.y) > 4 || e.isStatic) continue;
      GameMethods.damageMob?.(e.id, Math.ceil(e.maxHealth * (e.missionBoss ? 0.05 : d.s.foe)), d.bolt ? 'lightning' : 'fireball', 'player-dot');
      if (e.health > 0 && !e.missionBoss) stagger(e, 600);
    }
    d.then?.();
  }
  return {
    clear() { struck = []; fallen = []; boltAt = 0; again.clear(); felt.clear(); },
    /** The leader's, four times a second; `trial`: while one goes on. */
    tick(laws: readonly RoadLaw[], trial: boolean) {
      const t = now();
      if (laws.includes('storm') && trial) {
        const all = feet();
        boltAt ||= t + BOLT.everyMs;
        if (t > boltAt && all.length) { boltAt = t + BOLT.everyMs / Math.sqrt(all.length); marks(all[turn++ % all.length]!, BOLT, true); }
      }
      for (const f of fallen.filter((o) => o.due <= t)) { const id = rises(f, f.at, f.health); if (id !== null) { again.add(id); show('nova', 500, { ...f.at, r: 2 }); sound('riftRise', f.at, 1.7, 40); } }
      fallen = fallen.filter((o) => o.due > t);
    },
    marks,
    /** Every frame, the leader's: a ring that has closed is struck then, and not at the next look at it. */
    land() {
      const t = now(), all = struck.filter((o) => o.at <= t);
      if (!all.length) return;
      struck = struck.filter((o) => o.at > t);
      for (const d of all) lands(d);
    },
    /** Somebody is still to get up. */
    owed: () => fallen.length > 0,
    /** One of the island's fell, whoever felled it. */
    fell(laws: readonly RoadLaw[], e: Mob) {
      const at = { x: e.position.x, y: e.position.y - 0.5, z: e.position.z };
      if (!ground(e.position)) return; // over the edge it is gone, and all of it
      if (laws.includes('burst')) marks(at, BURST, false);
      if (laws.includes('twice') && !again.has(e.id) && !e.missionBoss && !e.isStatic) fallen.push({ type: e.type, at, due: now() + TWICE.ms, health: Math.max(1, Math.round(e.maxHealth * TWICE.health)) });
    },
    /** Every frame, the leader's: whatever has just been hurt, by a blade, a spell or a sword of light, flies off, or floats up where nothing weighs anything. */
    hurt(laws: readonly RoadLaw[]) {
      const flies = laws.includes('fling'), floats = laws.includes('moon');
      if (!flies && !floats) return;
      const t = now(), all = feet();
      for (const e of foes()) {
        const was = felt.get(e.id);
        if (!was) { felt.set(e.id, { health: e.health, at: -Infinity }); continue; }
        const lost = was.health - e.health;
        was.health = e.health;
        if (lost < e.maxHealth * FELT.share || e.health <= 0 || t - was.at < FELT.everyMs || isLoose(e)) continue;
        const from = [...all].sort((a, b) => far(a, e.position) - far(b, e.position))[0];
        was.at = t;
        if (flies && from) fling(e, { x: e.position.x - from.x, y: floats ? 0.35 : 0.12, z: e.position.z - from.z }, 'player', 1, FLING_MPS); else if (floats) hang(e, LIFT.ms, 'player', true, LIFT.high);
      }
    },
    /** This player felled one: the coins that brings. */
    killed(laws: readonly RoadLaw[], paid: boolean) {
      const s = getState();
      if (laws.includes('thirst')) s.healPlayer(Math.ceil(s.maxHealth * THIRST_HEALS));
      return laws.includes('gold') ? (paid ? 1 : GOLD.kill) : 0;
    },
    /** Every frame, on each page: the coins a wound has just knocked out of this player, of `have` won on the road. */
    wounds(laws: readonly RoadLaw[], have: number) {
      const { lastHurtAt } = getState();
      if (lastHurtAt === hurtAt) return 0;
      const first = hurtAt === null && lost === 0; hurtAt = lastHurtAt; lost += 1;
      return first || !laws.includes('gold') ? 0 : Math.min(GOLD.wound, have);
    },
  };
}
