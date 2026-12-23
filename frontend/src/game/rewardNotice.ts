// What a reward paid, as the list var of a reward notice (ui/notifications.js renders each part in the language shown
// when the toast is shown, joined by the language's separator). An item keeps its authored name in every language.
import type { Line } from '../i18n/i18n.ts';

/** The parts of a reward: its XP, its coins and each item stack, those it paid only. */
export function rewardParts(xp: number, coins: number, items: readonly { item: string; count: number }[] = []) {
  const parts: { key: Line; vars: { n: number; item?: string } }[] = [];
  if (xp > 0) parts.push({ key: 'notice.xp', vars: { n: xp } });
  if (coins > 0) parts.push({ key: 'notice.coins', vars: { n: coins } });
  for (const it of items) parts.push({ key: 'notice.itemCount', vars: { n: it.count, item: it.item } });
  return parts;
}
