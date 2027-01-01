// creaturePat.ts: a pat for whichever of the squad stands before its player, as the pup and the cat have theirs. A new player tried it on her first morning and
// again on her first night, and got the same old neighbour's speech each time (playtest, 31 Dec 2026). They keep out of the picture (game/squadAI.ts), and stepped
// aside from whoever turned to them: one that its player stands and looks at comes to the hand now, and waits there for a moment.
import type { Ally } from '../ecs/entity.ts';
import { feetUnderEye } from '../combat/blowPath.ts';
import { alliesQuery } from '../ecs/world.ts';
import { getStance } from '../game/combatStance.ts';
import { entityName } from '../game/creatureName.ts';
import { bodyRadius, bodySizeOf } from '../game/mobSlide.ts';
import { isCalm } from '../game/vitality.ts';
import { worldNow } from '../game/worldClock.ts';
import { t } from '../i18n/i18n.ts';
import { me } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';
import { atHand } from './atHand.ts';
import { carries } from './mounts.ts';
import { riding } from './ride.ts';

/** From its skin to the hand. */
const REACH_M = 1.5;
/** They are always about their player: it is asked for only once they stand, and one that was patted is content for this long. One that came for nothing goes its way again. */
const STILL_MS = 450, STILL_M = 0.12, CONTENT_MS = 40_000, WAITS_MS = 7000;
/** One that carries its player is patted before it is first climbed on, and then not again for so long: whoever comes back to it means to ride. */
const RIDDEN_MS = 600_000;
/** Seen from behind, one right before the hero is hidden by them: it stops to one side, SIDE radians off, and the wider it is the farther, up to ASIDE. It is meant so near the middle of the view, as a cosine on the ground, and no farther off than this; and it stops this far from them, metres to its own edge. */
const MEANT = 0.88, CALLS_M = 7, STOPS_M = 0.95, SIDE = 0.5, ASIDE = 0.62, GLAD_MS = 2600;
const content = new WeakMap<Ally, number>();
const stood = { x: NaN, z: NaN, since: 0 };

function stands(): boolean {
  const p = me(), now = worldNow();
  if (!(Math.hypot(p.x - stood.x, p.z - stood.z) < STILL_M)) Object.assign(stood, { x: p.x, z: p.z, since: now });
  return now - stood.since >= STILL_MS;
}
/** It wants no pat for now. */
export const contents = (a: Ally) => { content.set(a, worldNow() + (carries(a.type) ? RIDDEN_MS : CONTENT_MS)); };
/** The one that patMate would pat from here. */
export function patting(): Ally | null {
  const s = useGameStore.getState(), now = worldNow();
  if (!stands() || riding() || s.beastFormActive || !isCalm(getStance(), s.lastHurtAt, now)) return null;
  for (const a of alliesQuery.entities) {
    const { x, y, z } = a.position;
    if (a.health > 0 && !a.riseFor && !a.carries && !a.played && !((content.get(a) ?? 0) > now) && atHand({ x, y: y - 0.5, z }, REACH_M + bodyRadius(a))) return a;
  }
  return null;
}
let comer: Ally | null = null, since = 0, side = 1;
/** Fifteen times a second, with the way they look, a metre long. */
export function comesToHand(look: Flat | null): (Flat & { id: Ally['id'] }) | null {
  const s = useGameStore.getState(), now = worldNow(), p = me(), feet = feetUnderEye(p.y);
  const may = (a: Ally) => a.health > 0 && !a.riseFor && !a.carries && !a.played && !a.change && !((content.get(a) ?? 0) > now) && Math.abs(a.position.y - 0.5 - feet) < 1.6;
  if (!look || !stands() || riding() || s.beastFormActive || s.coach || !isCalm(getStance(), s.lastHurtAt, now)) { comer = null; return null; }
  if (comer && now - since > WAITS_MS) content.set(comer, now + CONTENT_MS);
  if (comer && !may(comer) && !((comer.happyUntil ?? 0) > now && comer.health > 0)) comer = null; // it stays for the joy of it
  if (!comer) {
    let best = CALLS_M;
    const eye = s.gameCamera?.position ?? p; // seen from behind, the view is the camera's and not the body's
    for (const a of alliesQuery.entities) {
      const dx = a.position.x - p.x, dz = a.position.z - p.z, d = Math.hypot(dx, dz), ex = a.position.x - eye.x, ez = a.position.z - eye.z;
      if (d < best && (ex * look.x + ez * look.z) / (Math.hypot(ex, ez) || 1) >= MEANT && may(a)) { comer = a; best = d; side = dz * look.x - dx * look.z > 0 ? 1 : -1; }
    }
    since = now;
  }
  if (!comer) return null;
  const off = STOPS_M + bodyRadius(comer), turn = Math.min(ASIDE, Math.max(SIDE, Math.asin(Math.min(1, (bodySizeOf(comer)[0] / 2 + 0.3) / off))));
  const c = Math.cos(turn), aside = Math.sin(turn) * side;
  return { id: comer.id, x: p.x + (look.x * c - look.z * aside) * off, z: p.z + (look.z * c + look.x * aside) * off };
}
/** What the one that patMate would pat from here is called, or null. */
export const patOffer = (): string | null => { const a = patting(); return a && entityName(t, a); };

/** The talk verb by it. True when the press was its. */
export function patMate(): boolean {
  const a = patting();
  if (!a) return false;
  const s = useGameStore.getState(), now = worldNow(), { x, y, z } = a.position, tall = bodySizeOf(a)[1];
  contents(a);
  a.happyUntil = now + GLAD_MS;
  a.toss = { at: now, h: Math.max(0.15, 0.5 / Math.max(1, tall)), ms: 420 };
  s.playSpatialSound?.('littleGlad', [x, y + 0.3, z], 1.1 / Math.min(2, Math.max(0.7, tall)), 26);
  s.triggerGPUSparks?.({ x, y: y + tall * 0.6, z }, '#FF9BC2', 18, 'arcane');
  return true;
}
