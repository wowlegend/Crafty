// rewardNotice.ts: what a reward paid, as the parts of its notice (ui/notifications.ts puts each in the language shown). An item keeps its name in every one.
import type { Line } from '../i18n/i18n.ts';

/** The parts of a reward: its XP, its coins and each item stack, those it paid only. */
export function rewardParts(xp: number, coins: number, items: readonly { item: string; count: number }[] = []) {
  const parts: { key: Line; vars: { n: number; item?: string } }[] = [];
  if (xp > 0) parts.push({ key: 'notice.xp', vars: { n: xp } });
  if (coins > 0) parts.push({ key: 'notice.coins', vars: { n: coins } });
  for (const it of items) parts.push({ key: 'notice.itemCount', vars: { n: it.count, item: it.item } });
  return parts;
}
