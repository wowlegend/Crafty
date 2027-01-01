// card.ts: who this player is to others: a name drawn from a list and a colour, kept in this browser.
import { isInt, type Card } from './messages.ts';
import { cleanName, COLOURS, randomName } from './names.ts';

export const CARD_KEY = 'crafty.friendCard';
export function readCard(): Card {
  try {
    const c = JSON.parse(localStorage.getItem(CARD_KEY) || 'null');
    if (c) return { name: cleanName(c.name), colour: isInt(c.colour) && COLOURS[c.colour] ? c.colour : 0 };
  } catch { /* unreadable: a new one */ }
  const card = { name: randomName(), colour: Math.floor(Math.random() * COLOURS.length) };
  try { localStorage.setItem(CARD_KEY, JSON.stringify(card)); } catch { /* another each time, then */ } // the storybook and a kept hero call them by it
  return card;
}
