// boons.ts — the powers the Ember Rift gives, for as long as a run lasts: which there are, how they add up, and which three a
// player is offered. Pure. What the battle ones do is where the relic of the same power does it (game/relics.ts wornPower,
// arms/relicPowers.ts); the rest is missions/rift/powers.ts.
import type { BattlePower } from '../../game/relics.ts';
import type { Line } from '../../i18n/i18n.ts';

export type BoonId = Exclude<BattlePower, 'glass'> | 'might' | 'hide' | 'chain' | 'meteor' | 'hole' | 'frost' | 'phoenix' | 'feast'
  | 'blizzard' | 'firestorm' | 'bladestorm' | 'bloodthorn';
export type Boons = Partial<Record<BoonId, number>>;

interface Boon {
  color: string;
  /** How often it may be taken in one run. */
  max: number;
  /** Two powers in one: offered once both are held, and always when it can be. */
  of?: readonly [BoonId, BoonId];
}
export const BOONS: Readonly<Record<BoonId, Boon>> = Object.freeze({
  might: { color: '#FF6A3D', max: 6 },
  hide: { color: '#C9A06A', max: 4 },
  storm: { color: '#FFE45C', max: 3 },
  burst: { color: '#FF9A3A', max: 3 },
  blood: { color: '#FF4D6A', max: 3 },
  echo: { color: '#D9B8FF', max: 2 },
  winter: { color: '#9FE3FF', max: 2 },
  thorns: { color: '#8BE06A', max: 3 },
  blades: { color: '#A9C8FF', max: 3 },
  chain: { color: '#6FD6FF', max: 3 },
  meteor: { color: '#FF7A2A', max: 3 },
  hole: { color: '#A66BFF', max: 3 },
  frost: { color: '#7FD0FF', max: 3 },
  phoenix: { color: '#FFC24A', max: 2 },
  feast: { color: '#FF8FB0', max: 3 },
  blizzard: { color: '#FFD84A', max: 1, of: ['storm', 'winter'] },
  firestorm: { color: '#FFD84A', max: 1, of: ['meteor', 'burst'] },
  bladestorm: { color: '#FFD84A', max: 1, of: ['blades', 'might'] },
  bloodthorn: { color: '#FFD84A', max: 1, of: ['blood', 'thorns'] },
});
export const BOON_IDS = Object.keys(BOONS) as BoonId[];

export const held = (b: Boons | null | undefined, id: BoonId) => b?.[id] ?? 0;
export const isGold = (id: BoonId) => !!BOONS[id].of;

/** The golden power that `id` is a half of, for whoever has not got both, with its other half and whether that is held already. */
export function pairOf(id: BoonId, boons: Boons | null): { with: BoonId; into: BoonId; near: boolean } | null {
  for (const into of BOON_IDS) { const { of } = BOONS[into], other = of?.find((o) => o !== id); if (other && of!.includes(id) && !held(boons, id) && !held(boons, into)) return { with: other, into, near: held(boons, other) > 0 }; }
  return null;
}

/** Each power's numbers at one, two, three of it: what its words say and what it does. */
export const might = (n: number) => 25 * n;
export const hide = (n: number) => Math.round((1 - 0.85 ** n) * 100);
export const chainTo = (n: number) => 1 + 2 * n;
export const meteorSecs = (n: number) => [0, 11, 8, 6][Math.min(3, n)];
export const holeKills = (n: number) => [0, 12, 9, 6][Math.min(3, n)];
export const frostSecs = (n: number) => [0, 12, 9, 7][Math.min(3, n)];
const feastHeal = (n: number) => 15 * n;

/** The number in a power's words, once `n` of it are held. */
export function boonNumber(id: BoonId, n: number): number {
  switch (id) {
    case 'might': return might(n);
    case 'hide': return hide(n);
    case 'chain': return chainTo(n);
    case 'meteor': return meteorSecs(n);
    case 'hole': return holeKills(n);
    case 'frost': return frostSecs(n);
    case 'feast': return feastHeal(n);
    case 'storm': return 3 * n;
    case 'burst': return 40 * n;
    case 'blood': return 6 * n;
    case 'echo': return 60 * n;
    case 'winter': return 2 * n;
    case 'thorns': return 2 * n;
    case 'blades': return 2 * n;
    default: return n;
  }
}

/** Three different powers for a player who holds `b`: every golden one that is ready first, then others at random, and none of `not`. */
export function offerThree(b: Boons, not: readonly BoonId[] = []): BoonId[] {
  const open = BOON_IDS.filter((id) => held(b, id) < BOONS[id].max && !not.includes(id));
  const gold = open.filter((id) => BOONS[id].of?.every((need) => held(b, need) > 0));
  const plain = open.filter((id) => !isGold(id));
  const out = gold.slice(0, 1);
  while (out.length < 3 && plain.length) {
    // What a player has begun is twice as likely again, so a run grows a shape of its own.
    const weight = (id: BoonId) => (held(b, id) ? 2 : 1);
    let at = Math.random() * plain.reduce((sum, id) => sum + weight(id), 0);
    let i = 0;
    while (i < plain.length - 1 && (at -= weight(plain[i])) >= 0) i++;
    out.push(plain.splice(i, 1)[0]);
  }
  // The golden one stands in the middle.
  if (gold.length && out.length > 1) [out[0], out[1]] = [out[1], out[0]];
  return out;
}

/** What a stone says its power does, with `n` of it in hand once it is taken: the key of the line and its number. */
export function boonWords(id: BoonId, n: number): [Line, { n: number }] {
  return [id === 'phoenix' && n === 1 ? 'rift.boon.phoenix.once' : `rift.boon.${id}.text`, { n: boonNumber(id, n) }];
}
