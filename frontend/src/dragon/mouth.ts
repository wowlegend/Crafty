// mouth.ts: the fire in it. What Body.tsx is told to burn like, and what comes out of its jaws.
import { Color } from 'three';
import { bossCombat } from '../game/bossCombat.ts';
import { windupRamp } from '../game/attackTelegraph.ts';
import { BOSS_CONFIG } from '../game/bossConfig.ts';
import { DRAGON_GROWN, DRAGON_MOVES, tellMs } from '../game/dragonMoves.ts';
import { UI } from '../theme/tokens.ts';
import type { Frame, Self } from './self.ts';

/** How it glows at rest, and at the strike of a windup. */
export const HEAD_REST_GLOW = 0.6;
const HEAD_TELL_GLOW = 3.0;
const HEAD_GLOW = new Color(BOSS_CONFIG.secondaryColor), HIT_RED = new Color('#ef4444'), DANGER = new Color(UI.color.danger);

/** `ramp` (0 to 1) of the way through a windup, toward the danger red; a hit's flash wins. */
export function glowHead(d: Self, ramp: number) {
  const told = d.glow.current;
  if (!told) return;
  if (d.flash > 0) { told.emissive.copy(HIT_RED); told.emissiveIntensity = HEAD_TELL_GLOW; return; }
  told.emissive.copy(HEAD_GLOW).lerp(DANGER, ramp);
  told.emissiveIntensity = HEAD_REST_GLOW + (HEAD_TELL_GLOW - HEAD_REST_GLOW) * ramp;
}
/** The windup it is in, told by its glow. */
export const stepGlow = (d: Self, f: Frame) => glowHead(d, bossCombat.move ? windupRamp(f.now, bossCombat.windupUntil || bossCombat.castUntil, tellMs(bossCombat)) : 0);

export const spread = (v: number) => (Math.random() - 0.5) * 2 * v;

/** A glow gathering through the breath's windup and a rain's or a fireball's, then the breath itself. */
export function stepBreath(d: Self, { delta }: Frame) {
  if (!(delta > 0)) return;
  const rec = bossCombat, { fire, place: { x, y, z } } = d;
  const hx = Math.sin(rec.yaw), hz = Math.cos(rec.yaw), mx = x + hx * 3 * DRAGON_GROWN, my = y + 1.3 * DRAGON_GROWN, mz = z + hz * 3 * DRAGON_GROWN;
  if (rec.strike === 'breath') {
    const m = DRAGON_MOVES.breath;
    for (let n = Math.random() + delta * 130; n >= 1; n--) {
      const a = rec.yaw + (Math.random() - 0.5) * m.arc * 0.9, v = (m.reach / 0.48) * (0.75 + Math.random() * 0.35);
      fire.spark(mx, my, mz, Math.sin(a) * v, -0.5 + spread(1.2), Math.cos(a) * v, 1.2 + Math.random() * 1.5, 0.62, 'breath', 3);
    }
    if (Math.random() < delta * 45) { const a = rec.yaw + spread(m.arc * 0.5), v = m.reach * (0.9 + Math.random() * 0.8); fire.spark(mx, my, mz, Math.sin(a) * v, spread(3), Math.cos(a) * v, 0.12, 0.9, 'ember', -5); }
    if (Math.random() < delta * 14) { const a = rec.yaw + spread(m.arc * 0.5), r = m.reach * (0.5 + Math.random() * 0.45); fire.spark(x + Math.sin(a) * r, my, z + Math.cos(a) * r, Math.sin(a) * 4, 2, Math.cos(a) * 4, 3.4, 1.5, 'smoke', 1.5); }
  } else if ((rec.move === 'breath' || rec.move === 'fireball' || rec.move === 'barrage') && Math.random() < delta * 40) {
    fire.spark(mx + spread(0.9), my + spread(0.7), mz + spread(0.9), -hx, 0.5, -hz, 1.5, 0.35, 'flame', 0);
  } else if (rec.move === 'rage' && Math.random() < delta * 90) {
    const a = Math.random() * Math.PI * 2;
    fire.spark(x + Math.cos(a) * 3.7, y + Math.random() * 3, z + Math.sin(a) * 3.7, Math.cos(a) * 2, 3, Math.sin(a) * 2, 2.5, 0.7, 'violet', 3);
  }
}
