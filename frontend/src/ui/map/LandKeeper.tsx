// LandKeeper.tsx: what of the land the player has seen goes on their map as they walk (game/seenLand.ts), and their mark comes off it when they are there. What they
// see of a friend's land stays on this device: that world's save is its host's, and holds the host's own map. Draws nothing.
import { useEffect } from 'react';
import { liveMark, look, readSeen, writeSeen, type Seen } from '../../game/seenLand.ts';
import { SPAWN_FREEZE_Y } from '../../game/spawnPlacement.ts';
import { leadsWorld } from '../../net/company.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import type { Flat } from '../../types/place.ts';
import { surfaceBlockAt } from '../../world/climate.ts';
import { SEA_LEVEL } from '../../world/oceanProfile.ts';
import { SPRINGS } from '../../world/worldSeed.ts';

const EVERY_MS = 500, THERE_M = 7, THERE_UP_M = 12;
/** The body's middle over the feet, near enough. */
const MIDDLE_M = 1;

let read: { saved: string; seen: Seen } | null = null;
/** The land seen, read once from what the store holds of it. */
export const seenNow = (saved: string): Seen => (read?.saved === saved ? read.seen : (read = { saved, seen: readSeen(saved) }).seen);

const ABROAD = 'crafty_friends_land', LANDS = 4;
type Abroad = [seed: number, seen: string, mark: Flat | null][];
/** What was seen of friends' lands, the last visited first. */
function abroad(): Abroad {
  try { const v: unknown = JSON.parse(localStorage.getItem(ABROAD) ?? '[]'); return Array.isArray(v) ? v.filter((e) => Array.isArray(e) && typeof e[1] === 'string') : []; } catch { return []; }
}
function keepAbroad(seed: number, seen: string, mark: Flat | null) {
  try { localStorage.setItem(ABROAD, JSON.stringify([[seed, seen, mark], ...abroad().filter(([s]) => s % SPRINGS !== seed % SPRINGS)].slice(0, LANDS))); } catch { /* full or shut: this visit only */ }
}

export function LandKeeper() {
  useEffect(() => {
    let of: number | null = null, kept: Pick<Abroad[number], 1 | 2> | null = null;
    const id = setInterval(() => {
      const s = useGameStore.getState(), p = s.playerPosition;
      if (!p || !s.gameStarted || s.atTitle || s.isAlive === false || s.resumeSpawn || s.missionShot) return;
      if (Math.abs(p.y - SPAWN_FREEZE_Y) < 1.5) return; // held in the sky till the ground is there
      if (!leadsWorld() && of !== s.worldLoadedAt) {
        of = s.worldLoadedAt;
        const was = abroad().find(([seed]) => seed % SPRINGS === s.worldSeed % SPRINGS);
        if (was) {
          const mine = readSeen(was[1]).map((b, i) => b | seenNow(s.landSeen)[i]);
          useGameStore.setState({ landSeen: writeSeen(mine), landMark: s.landMark ?? liveMark(was[2]) });
          return;
        }
      }
      const was = seenNow(s.landSeen), { groundY, isWater } = surfaceBlockAt(p.x, p.z), over = p.y - MIDDLE_M - groundY, seen = look(was, p, over);
      const up = isWater ? Math.min(over, p.y - MIDDLE_M - SEA_LEVEL) : over; // on the deep the bed lies far under whoever is there
      if (seen !== was) { const saved = writeSeen(seen); read = { saved, seen }; useGameStore.setState({ landSeen: saved }); }
      if (s.landMark && Math.hypot(p.x - s.landMark.x, p.z - s.landMark.z) < THERE_M && Math.abs(up) < THERE_UP_M) {
        useGameStore.setState({ landMark: null });
        s.playSpatialSound?.('rune', [p.x, p.y, p.z], 1.2, 12);
      }
      const now = useGameStore.getState();
      if (!leadsWorld() && (kept?.[1] !== now.landSeen || kept[2] !== now.landMark)) { kept = { 1: now.landSeen, 2: now.landMark }; keepAbroad(now.worldSeed, now.landSeen, now.landMark); }
    }, EVERY_MS);
    return () => clearInterval(id);
  }, []);
  return null;
}
