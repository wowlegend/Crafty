// knight.ts: the kneeling knight is still on watch. Bow to it and what is left of him gets up, a man of stone, for a duel.
// He keeps his guard up between his blows: what opens him is his own blow, spent; a great blow, which breaks the guard; or
// somebody who has got behind him. Half beaten, he salutes, his blade lights up, and he stops being polite.
import type { Mob } from '../../ecs/entity.ts';
import { MOB_TYPES, type MobType } from '../../game/mobTypes.ts';
import { holdGreat } from '../../game/greatOnes.ts';
import { madeFor } from '../../night/might.ts';
import { me, players } from '../../net/players.ts';
import { kindOf } from '../../game/mobMoves.ts';
import { chestInReach } from '../../game/chestBoard.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import { film } from '../shot.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { Statue } from './statues.ts';
import { eyeAt, fromStatue, OPEN, type Kind, type Shared } from './kind.ts';

/** What he is to the rest of the game: a kind of monster that only this place stands up (weight 0), known by his own line. */
export const SWORN: MobType = { bank: 0, color: '#A9A698', health: 260, speed: 2.4, damage: 15, xp: 60, passive: false, bodySize: [1, 2.1, 0.8], headSize: [0.6, 0.6, 0.6], weight: 0, displayName: 'Kneeling Knight' };
export const registerSworn = () => { MOB_TYPES.sworn = SWORN; };

/** How long he takes to get up; how long his salute at half his strength; how much quicker lit; and his health, in light blows of whoever is
 *  here, and what a blow of his costs them of theirs (night/might.ts). */
export const DUEL = Object.freeze({ wakeMs: 2700, saluteMs: 1500, lit: 1.25, blows: 62, share: 0.12, brokenMs: 1100, kneelsMs: 1500 });
/** Where he gets up, in the statue's frame, the first that is not on somebody's toes. */
const SPOTS: readonly Flat[] = [{ x: 0, z: 5.6 }, { x: -6.5, z: 3 }, { x: 6.5, z: 3 }];
/** The flat of the statue's own blade: where it is and how tall it stands, metres. */
export const BLADE = Object.freeze({ x: 0, up: 4, top: 20, z: -8.4 });
/** How near one bows; how far off somebody must be for him to be told of; and how far he follows before he goes back to his post. */
const BOW_M = 13, TOLD_M = 26, LEAVE_M = 40;
const YOURS_M = 4.5;

export function makeKnight({ found, since, ask, last, away, sees, say, sound, once, later, mobs, remove, spawn }: Shared) {
  const opens = new Map<number, number>(); // until when each is open after his last blow, on this browser's clock
  const seen = new Set<number>(); // whose rising this browser has shown
  const bare = new Set<string>(); // the statues whose man this browser has no body for yet
  const foe = (s: Statue): Mob | null => { for (const e of mobs()) if (e.missionSworn === s.key && e.health > 0 && !e.dyingUntil) return e; return null; };
  const at = (s: Statue, p: Flat & { up: number }) => ({ ...fromStatue(s, p), y: s.y + p.up });
  const over = (e: Mob, up = 0.8): Point => ({ x: e.position.x, y: e.position.y + up, z: e.position.z });

  /** Whether a blow from `from` would meet his guard. */
  const guards = (e: Mob, from: Flat, now: number) => {
    if ((e.staggerUntil ?? 0) > now || (e.windupUntil ?? 0) > now || e.rushing || (opens.get(e.id) ?? 0) > now) return false;
    const x = from.x - e.position.x, z = from.z - e.position.z, d = Math.hypot(x, z) || 1;
    return (x * Math.sin(e.rotation) + z * Math.cos(e.rotation)) / d > 0.15;
  };

  const kind: Kind = {
    kind: 'guardian',
    prizeIn: 5200,
    prize: { rune: 'secret.knight.rune', coins: 'secret.knight.coins' },
    tick(s, d) {
      const e = foe(s);
      if (e && !seen.has(e.id)) {
        seen.add(e.id);
        if (d > TOLD_M * 2) return;
        sound('stoneRise', over(e), 1, 60);
        if (d < TOLD_M) {
          later(DUEL.wakeMs - 200, () => say('secret.knight.rises.text'));
          const f = { x: Math.sin(e.rotation), z: Math.cos(e.rotation) }, p = over(e, 0);
          film([{ from: { x: p.x + f.x * 3.7 + f.z * 1.9, y: p.y + 0.2, z: p.z + f.z * 3.7 - f.x * 1.9 }, to: { x: p.x + f.x * 3 + f.z * 1.1, y: p.y + 0.5, z: p.z + f.z * 3 - f.x * 1.1 }, look: over(e, 0.3), lookTo: over(e, 1.2), ms: DUEL.wakeMs - 300, title: 'secret.knight.rises' }]);
        }
      }
      if (!e && d < TOLD_M && found(s.key) < OPEN && once(`knight ${s.key}`)) say('secret.knight.waits');
    },
    lead(s) {
      const e = foe(s);
      if (!e) return;
      if (!players().some((p) => away(p, s) < LEAVE_M && (p.id !== me().id || useGameStore.getState().isAlive !== false))) { remove(e); return; }
      if (!e.missionLit && e.health < e.maxHealth / 2) {
        // His second half: a word of respect first, in which nobody strikes.
        e.missionLit = true;
        e.speed = SWORN.speed * DUEL.lit;
        e.windupUntil = 0;
        holdGreat(e, worldNow() + DUEL.saluteMs);
      }
    },
    asked(s, n, by, step) {
      if (away(by, s) > LEAVE_M) return null;
      if (step === 'won') return n < OPEN ? last('guardian') : null;
      if (step !== 'bow' || foe(s)) return null;
      const spots = SPOTS.map((p) => fromStatue(s, p)), p = spots.find((q) => away(by, q) > YOURS_M) ?? spots[0];
      const { health, damage } = madeFor(useGameStore.getState(), players().filter((q) => q.alive && away(q, s) < TOLD_M), DUEL, 'knight'), until = worldNow() + DUEL.wakeMs;
      spawn(p.x, p.z, 'sworn', {
        mission: 'knight', missionSworn: s.key, missionBody: true, missionBoss: true, nameKey: 'mission.knight.name', isAggro: true,
        rotation: Math.atan2(by.x - p.x, by.z - p.z), great: 'knight', staggerUntil: until, downUntil: until, health, maxHealth: health, damage,
      });
      return null; // the count moves when he yields
    },
    changed(s, n, here) {
      if (!here || n < OPEN) return;
      later(DUEL.kneelsMs, () => {
        sound('gateOpen', at(s, BLADE), 0.7, 80);
        if (!sees(s, LEAVE_M)) return;
        useGameStore.setState({ missionCard: { id: 'secret.knight.won', at: worldNow() } });
        film([{ from: eyeAt(s, 9, 2.4, 15), to: eyeAt(s, 7, 5, 13), look: at(s, { ...BLADE, up: 7 }), lookTo: at(s, { ...BLADE, up: 17 }), ms: 3800, title: 'secret.knight.won' }]);
      });
    },
    use(s) { return !!kind.offer!(s) && ask(s, 'bow'); },
    offer(s): Line | null {
      if (away(me(), s) >= BOW_M || foe(s) || bare.has(s.key) || since(s.key) <= 9000) return null;
      const { treasureChestsList, playerPosition } = useGameStore.getState();
      if (chestInReach(treasureChestsList, playerPosition)) return null; // the one on his altar: Talk opens it only where no mission wants the press
      return found(s.key) >= OPEN ? 'secret.knight.again' : 'secret.knight.bow';
    },
  };

  return {
    ...kind, foe,
    /** His view says whether his body is here (KnightView.tsx): until it is nobody bows, or he would get up unseen and strike. */
    drawable(key: string, yes: boolean) { if (yes) bare.delete(key); else bare.add(key); },
    /** Whether this one is still in the world. */
    up: (e: Mob) => mobs().includes(e),
    /** Each frame, on every browser: whether his guard meets this player's blow. What he is open for after a blow is read off the
     *  blow, so that friends' browsers, which only see him swing, agree. */
    frame(e: Mob, now: number): boolean {
      const until = e.windupUntil ?? 0;
      if (until > now) opens.set(e.id, until + 160 + (kindOf('sworn').moves[e.act ?? '']?.rest ?? 800));
      const up = !e.dyingUntil && guards(e, me(), now);
      e.crusted = up;
      return up;
    },
    /** This player swung: a great blow at him breaks his guard. */
    swing(from: Point, dir: Point, heavy: boolean) {
      if (!heavy) return;
      const now = worldNow();
      for (const e of mobs()) {
        if (!e.missionSworn || !e.crusted || e.dyingUntil) continue;
        const x = e.position.x - from.x, z = e.position.z - from.z, d = Math.hypot(x, z);
        if (d > 4.4 || x * dir.x + z * dir.z < 0.5 * d) continue;
        opens.set(e.id, now + DUEL.brokenMs);
        holdGreat(e, now + DUEL.brokenMs);
        e.crusted = false;
        sound('parry', over(e), 0.8, 30);
      }
    },
    clang(e: Mob, source?: string) {
      const now = worldNow();
      if (!e.missionSworn || source !== 'player' && source !== 'player-blade' || now - (e.clangAt || 0) < 300) return;
      e.clangAt = now;
      sound('clang', over(e), 1.15, 24);
      if (once(`guard ${e.id}`)) say('secret.knight.guard');
    },
    /** He was beaten: told by whoever struck last. */
    killed(e: Mob, s: Statue | null) { if (e.missionSworn && s) ask(s, 'won'); },
    reset() { opens.clear(); seen.clear(); },
  };
}
