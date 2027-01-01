import { describe, expect, it } from 'vitest';
import { CRATE_WEAPONS, ALL_WEAPONS, CRATE_RARITIES, SWORD_MOVES, weaponMoves, weaponBase, giantOf, TEMPER_MAX } from './weapons.js';
import { ODDS, GUARANTEE, EMPTY_CRATES, liveCrates, liveSure, owePrize, rollCrate, reelStrip, forgeable, forgeCopies, copiesOf, sellSpare, cratesUntil } from './crates.js';
import { makeSeededRandom } from './seededRandom.ts';
import { getItemSlot, getWeaponBaseDamage } from './equipment.js';
import { getItemRarity, getItemIcon } from '../data/items.js';

const bag = (blocks, weapon = null, extra = {}) => ({ inventory: { blocks, tools: {}, magic: {} }, equipment: { weapon }, coins: 0, weaponTemper: {}, ...extra });

describe('the crate', () => {
  it('gives what it says: the odds sum to 100 and a long run lands near them or better', () => {
    expect(Object.values(ODDS).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
    const rnd = makeSeededRandom('crates');
    const n = 20000;
    const got = Object.fromEntries(CRATE_RARITIES.map((r) => [r, 0]));
    let rec = EMPTY_CRATES;
    for (let i = 0; i < n; i++) { const r = rollCrate(rec, rnd(), rnd()); rec = r.crates; got[r.weapon.rarity]++; }
    for (const r of ['rare', 'legendary', 'mythic']) expect((got[r] / n) * 100, r).toBeGreaterThan(ODDS[r] * 0.95);
    expect((got.common / n) * 100).toBeLessThan(ODDS.common + 1);
    expect(rec.opened).toBe(n);
  });

  it('keeps every guarantee on the worst luck there is', () => {
    let rec = EMPTY_CRATES;
    const last = { rare: 0, legendary: 0, mythic: 0 };
    const rank = (r) => CRATE_RARITIES.indexOf(r);
    for (let i = 1; i <= 200; i++) {
      const due = cratesUntil(rec);
      const r = rollCrate(rec, 0, 0);
      rec = r.crates;
      for (const k of Object.keys(last)) {
        if (rank(r.weapon.rarity) >= rank(k)) last[k] = i;
        expect(i - last[k], `${k} at ${i}`).toBeLessThan(GUARANTEE[k]);
        if (due[k] === 1) expect(last[k]).toBe(i);
      }
    }
  });

  it('gives every weapon won in the Rift, one a crate, whatever was opened in between', () => {
    const won = liveCrates(JSON.parse(JSON.stringify(owePrize(owePrize({ ...EMPTY_CRATES, legendary: 12 }, 'legendary'), 'mythic'))));
    expect(cratesUntil(won)).toMatchObject({ legendary: 1, mythic: 1 });
    let rec = won;
    const open = (u) => { const r = rollCrate(rec, u, 0); rec = r.crates; return r.weapon.rarity; };
    expect([open(0), open(0), open(0)]).toEqual(['mythic', 'legendary', 'common']);
    rec = won;
    expect([open(0.9999), open(0), open(0), open(0)], 'one that luck gave first').toEqual(['mythic', 'mythic', 'legendary', 'common']);
  });

  it('the first fight\'s own holds a rare weapon at the least, and the next is any crate again', () => {
    const its = { ...EMPTY_CRATES, first: true };
    expect(cratesUntil(its).rare).toBe(1);
    const one = rollCrate(its, 0, 0);
    expect(one.weapon.rarity).toBe('rare');
    expect(rollCrate(one.crates, 0, 0).weapon.rarity).toBe('common');
    expect(rollCrate(its, 0.999999, 0).weapon.rarity, 'luck is kept').toBe('mythic');
  });

  it('spins the winner to the stop', () => {
    const w = CRATE_WEAPONS[15];
    const strip = reelStrip(w, makeSeededRandom('reel'));
    expect(strip[37]).toBe(w);
    expect(strip.every(Boolean)).toBe(true);
  });

  it('reads a broken save as a fresh record', () => {
    expect(liveCrates(null)).toEqual(EMPTY_CRATES);
    expect(liveCrates({ opened: 3.7, gift: false, rare: -2, mythic: 'x' })).toEqual({ opened: 3, gift: false, rare: 0, legendary: 0, mythic: 0 });
    expect([undefined, { 0: { plus: 3 } }].map(liveSure)).toEqual([[], []]);
    expect(liveSure([null, 7, { least: 'golden', plus: -3 }, { least: 'rare', plus: 1e9 }, { plus: 2.5, item: 'x' }])).toEqual([{ least: 'rare', plus: TEMPER_MAX }, { plus: 2 }]);
    expect(liveSure(Array(5000).fill({ plus: 1 })).length).toBeLessThan(100);
  });
});

describe('every weapon', () => {
  it('can be held, named, drawn as an icon and swung', () => {
    for (const w of ALL_WEAPONS) {
      expect(getItemSlot(w.name), w.name).toBe('weapon');
      expect(getItemRarity(w.name), w.name).toBe(w.rarity);
      expect(getItemIcon(w.name), w.name).toBeTruthy();
      expect(getWeaponBaseDamage(w.name), w.name).toBeGreaterThanOrEqual(16);
      const m = weaponMoves(w.name);
      expect(m).not.toBe(SWORD_MOVES);
      expect(m.sweeps).toHaveLength(m.steps);
    }
  });

  const perSecond = (m, base) => {
    let ms = 0, dealt = 0;
    for (let i = 1; i <= m.steps; i++) { dealt += m.shapes[i].damageMult * base; ms += i === m.steps ? m.recoveryMs : m.cooldownMs; }
    return dealt / (ms / 1000);
  };

  it('a giant does a little more a second than its plain one, a giant mythic far more than anything', () => {
    let top = 0;
    for (const w of CRATE_WEAPONS) {
      const plain = perSecond(weaponMoves(w.name), w.base);
      const giant = perSecond(weaponMoves(giantOf(w.name)), w.base);
      const gain = giant / plain;
      if (w.rarity === 'mythic') { expect(gain).toBeGreaterThan(1.5); expect(giant).toBeGreaterThan(top * 1.2); } else { expect(gain).toBeGreaterThan(1.05); expect(gain).toBeLessThan(1.25); top = Math.max(top, giant); }
      expect(weaponMoves(giantOf(w.name)).reach).toBeGreaterThan(weaponMoves(w.name).reach);
    }
  });

  it('no kind of weapon is the only one worth holding: within a quarter of the sword, blow for blow', () => {
    const sword = perSecond(SWORD_MOVES, 1);
    for (const w of CRATE_WEAPONS) expect(perSecond(weaponMoves(w.name), 1) / sword, w.style).toSatisfy((r) => r > 0.9 && r < 1.25);
  });
});

describe('two of a kind', () => {
  it('make one giant and leave no copy behind', () => {
    const s = bag({ Emberbrand: 2 }, 'Iron Sword');
    const r = forgeCopies(s, 'Emberbrand');
    expect(r.inventory.blocks).toMatchObject({ Emberbrand: 0, 'Giant Emberbrand': 1 });
    expect(r.equipment.weapon).toBe('Iron Sword');
  });

  it('ask when one of them is in hand, and the giant takes its place there', () => {
    const s = bag({ Everfrost: 1 }, 'Everfrost');
    expect(forgeable(s)[0]).toMatchObject({ kind: 'giant', usesHeld: true, copies: 2 });
    const r = forgeCopies(s, 'Everfrost');
    expect(r.equipment.weapon).toBe('Giant Everfrost');
    expect(copiesOf({ ...s, ...r }, 'Everfrost')).toBe(0);
  });

  it('are needed: one alone forges nothing', () => {
    expect(forgeable(bag({ Everfrost: 1 }))).toEqual([]);
    expect(forgeCopies(bag({ Everfrost: 1 }), 'Everfrost')).toBeNull();
  });

  it('a third tempers the giant, up to its limit, and a spare sells', () => {
    let s = bag({ Reaver: TEMPER_MAX + 4 }, 'Giant Reaver');
    for (let i = 1; i <= TEMPER_MAX; i++) {
      const r = forgeCopies(s, 'Reaver');
      s = { ...s, ...r };
      expect(s.weaponTemper['Giant Reaver']).toBe(i);
      expect(weaponBase('Giant Reaver', i)).toBeGreaterThan(weaponBase('Giant Reaver', i - 1));
    }
    expect(forgeCopies(s, 'Reaver')).toBeNull();
    expect(copiesOf(s, 'Reaver')).toBe(4);
    expect(sellSpare(s, 'Reaver').coins).toBeGreaterThan(0);
    expect(sellSpare(bag({}, 'Reaver'), 'Reaver')).toBeNull();
  });

  it('a tempered giant takes its temper with it when it is sold, and the next one is new', () => {
    const s = bag({ Reaver: 3, 'Giant Reaver': 1 }, null, { weaponTemper: { 'Giant Reaver': 5, 'Giant Everfrost': 2 } });
    const sold = { ...s, ...sellSpare(s, 'Giant Reaver') };
    expect(sold.weaponTemper).toEqual({ 'Giant Everfrost': 2 });
    expect({ ...sold, ...forgeCopies(sold, 'Reaver') }.weaponTemper['Giant Reaver'] ?? 0).toBe(0);
    const twin = { ...s, chests: new Map([['0_0_0', { inventory: { 'Giant Reaver': 1 } }]]) };
    expect(sellSpare(twin, 'Giant Reaver').weaponTemper['Giant Reaver'], 'its twin in a chest lost its temper').toBe(5);
  });
});
