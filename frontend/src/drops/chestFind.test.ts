// What the chests of a land are, and what is in one: told apart from afar, the good ones few, and never a potion for who has plenty.
import { expect, it } from 'vitest';
import { CRATE_PRICE } from '../game/crates.ts';
import { bitesAt, findIn, kindAt, landmarkKind, type ChestKind } from './chestFind.ts';

const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const share = (kind: ChestKind, x0: number, seed: number) => {
  let n = 0;
  for (let x = 0; x < 60; x++) for (let z = 0; z < 60; z++) if (kindAt(x0 + x, z, seed) === kind) n++;
  return n / 3600;
};

it('is the same for everybody who knows the land, and another in another land', () => {
  for (let i = 0; i < 50; i++) expect(kindAt(i * 7, -i * 3, 99)).toBe(kindAt(i * 7, -i * 3, 99));
  expect(Array.from({ length: 200 }, (_, i) => kindAt(i, i, 1)).join()).not.toBe(Array.from({ length: 200 }, (_, i) => kindAt(i, i, 2)).join());
});

it('is mostly oak near home, one in twenty gold, and more of the good ones far out', () => {
  for (const seed of [1, 777, 2 ** 31]) {
    expect(share('gold', 0, seed)).toBeGreaterThan(0.03);
    expect(share('gold', 0, seed)).toBeLessThan(0.08);
    expect(share('iron', 0, seed)).toBeCloseTo(0.22, 1);
    expect(share('gold', 2000, seed)).toBeGreaterThan(share('gold', 0, seed));
  }
  expect(landmarkKind(10, 10)).toBe('iron');
  expect(landmarkKind(3000, 0)).toBe('gold');
});

it('pays coins every time, and more the better it looks', () => {
  const mean = (kind: ChestKind) => { const roll = dice(5); let sum = 0; for (let i = 0; i < 400; i++) sum += findIn(kind, 0, () => 0, roll).coins; return sum / 400; };
  const [oak, iron, gold] = [mean('oak'), mean('iron'), mean('gold')];
  expect(oak).toBeGreaterThan(2);
  expect(iron).toBeGreaterThan(oak * 2);
  expect(gold).toBeGreaterThan(CRATE_PRICE);
  expect(oak * 0.73 + iron * 0.22 + gold * 0.05, 'one chest after another is no faster way to a crate than the nights').toBeLessThan(CRATE_PRICE / 4);
});

it('holds no potion for who has three of each, and one they are short of for who has not', () => {
  const roll = dice(9);
  for (let i = 0; i < 300; i++) expect(findIn('oak', 0, () => 3, roll).items.some((item) => item.endsWith('Potion'))).toBe(false);
  let mana = 0;
  for (let i = 0; i < 300; i++) for (const item of findIn('oak', 0, (it) => (it === 'Health Potion' ? 9 : 0), roll).items) { expect(item).not.toBe('Health Potion'); if (item === 'Mana Potion') mana++; }
  expect(mana).toBeGreaterThan(100);
});

it('has something in every gold one worth running home with', () => {
  const roll = dice(3);
  let crates = 0;
  for (let i = 0; i < 300; i++) { const f = findIn('gold', 0, () => 0, roll); expect(f.items).toContain('Diamond'); if (f.crate) crates++; else expect(f.items).toContain('Golden Crown'); }
  expect(crates).toBeGreaterThan(120);
});

it('is now and then no chest at all: never by home, one place in fourteen elsewhere, and a vault only in the far land', () => {
  let bites = 0;
  for (let x = -40; x < 40; x += 2) for (let z = -40; z < 40; z += 2) expect(bitesAt(x, z, 7)).toBeNull();
  for (let x = 100; x < 200; x++) for (let z = 0; z < 60; z++) { const who = bitesAt(x, z, 7); expect(who).not.toBe('vaultmaw'); if (who) bites++; }
  expect(bites / 6000).toBeGreaterThan(0.05);
  expect(bites / 6000).toBeLessThan(0.09);
  const far = new Set(Array.from({ length: 3000 }, (_, i) => bitesAt(900 + (i % 60), Math.floor(i / 60), 7)));
  expect([...far].sort()).toEqual(['lockjaw', 'vaultmaw', null].sort());
});
