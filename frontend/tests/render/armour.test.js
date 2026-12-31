// The armour that is seen on a hero (src/render/armour.ts): every piece the game gives has plates of its own, on joints the heroes have, and what a
// suit says it hides is said of the heroes as they are now.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARMOUR_SLOTS, armourLook, armourTold, BARE, SUITS, suitsOf } from '../../src/game/armour.ts';
import { EQUIPMENT_STATS, getItemSlot } from '../../src/game/equipment.ts';
import { HEROES } from '../../src/game/heroes.ts';
import { partOf } from '../../src/render/armour.ts';

const model = (name) => { const b = readFileSync(new URL(`../../src/render/models/${name}.glb`, import.meta.url)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))); };
const triangles = (doc, name) => doc.accessors[doc.meshes.find((m) => m.name === name).primitives[0].indices].count / 3;
const pieces = Object.keys(EQUIPMENT_STATS).filter((i) => ARMOUR_SLOTS.includes(getItemSlot(i)));

it('shows every piece of armour there is', () => {
  expect(pieces.length).toBeGreaterThan(13);
  for (const i of pieces) expect(armourLook({ [getItemSlot(i)]: i }), i).not.toBe(BARE);
  expect(armourLook({ head: 'Iron Helmet', chest: 'Leather Chestplate', weapon: 'Iron Sword' })).toBe('il--');
});

it('takes no nonsense from another page', () => {
  for (const bad of [undefined, null, 7, '', 'iiiii', 'xxxx', '-g--', 'toString', { length: 4 }]) expect(armourTold(bad)).toBe(BARE);
  for (const i of pieces) { const look = armourLook({ [getItemSlot(i)]: i }); expect(armourTold(look), i).toBe(look); }
});

describe.each(Object.entries(SUITS))('suit %s', (letter, name) => {
  const doc = model(`armour-${name}`), joints = doc.skins[0].joints.map((i) => doc.nodes[i].name);
  const worn = new Set(pieces.map((i) => [getItemSlot(i), armourLook({ [getItemSlot(i)]: i })]).filter(([, look]) => suitsOf(look).has(letter)).map(([slot]) => slot));

  it.each(HEROES.map((h) => h.id))('hangs on the joints of the %s, and says what of them it hides', (who) => {
    const hero = model(`hero-${who}`), has = new Set(hero.nodes.map((n) => n.name)), all = triangles(hero, `hero-${who}`) + triangles(hero, `hero-${who}-far`);
    expect(joints.filter((j) => j !== 'shield' && !has.has(j))).toEqual([]);
    const { hides } = doc.scenes[0].extras;
    for (const slot of worn) if (slot !== 'offhand') expect(hides[who][slot].reduce((a, b) => a + b, 0), slot).toBe(all);
  });

  it('is light enough to stand beside a hero', () => {
    expect(triangles(doc, `armour-${name}`)).toBeLessThan(19_000);
    expect(triangles(doc, `armour-${name}-far`)).toBeLessThan(2_600);
    expect(new Set(joints.map(partOf)).size).toBe(4);
  });
});
