import { describe, it, expect } from 'vitest';
import { BEATS, currentBeat, sanitizeSpine, talkAction, accept, handIn, onEvent, isGateKill } from './questSpine.js';

// THE QUEST SPINE'S RULES (W3-B; plans/2026-10-28-crafty-brief-quest-spine.md). Six beats in one order, each offered and
// handed in only by its giver; an ask is met only once taken on, by its own event, or by the world for the two beats
// that stand on it. Receipts for the mutants are in the commit that adds this file.

const ROLES = ['guide', 'smith', 'healer', 'merchant'];
const fresh = () => sanitizeSpine(null);

describe('the order', () => {
  it('is Pike, Mara, Wren, Pike, Bram, Pike: gate, forge, siege, shrine, captain, dragon', () => {
    expect(BEATS.map((b) => `${b.giver}:${b.id}`)).toEqual([
      'guide:gate', 'smith:forge', 'healer:siege', 'guide:shrine', 'merchant:captain', 'guide:dragon',
    ]);
  });
  it('a walk through all six: only the giver offers, takes and hands in; the story ends told', () => {
    const world = { litShrines: [], bossDefeated: false, hearthLit: true, hearthFlame: 1 };
    let s = fresh();
    for (let i = 0; i < BEATS.length; i++) {
      const beat = BEATS[i];
      for (const r of ROLES) expect(talkAction(s, r), `beat ${i} offered by ${r}`).toBe(r === beat.giver ? 'offer' : null);
      s = accept(s, world);
      expect(talkAction(s, beat.giver), `beat ${i} taken`).toBe('wait');
      expect(handIn(s), `beat ${i} handed in unmet`).toBe(s);
      s = beat.standing ? onEvent(s, 'world', { litShrines: ['1_1'], bossDefeated: true, questState: { stats: { kills: 1 } } }) : onEvent(s, beat.on, world);
      for (const r of ROLES) expect(talkAction(s, r), `beat ${i} hand-in to ${r}`).toBe(r === beat.giver ? 'handIn' : null);
      s = handIn(s);
      expect(s).toEqual({ index: i + 1, accepted: false, done: false });
    }
    expect(currentBeat(s)).toBeNull();
    for (const r of ROLES) expect(talkAction(s, r)).toBeNull();
  });
  it('at beat 2, Bram offers nothing and Wren takes no hand-in', () => {
    const s = { index: 1, accepted: true, done: true };
    expect(talkAction(s, 'merchant')).toBeNull();
    expect(talkAction(s, 'healer')).toBeNull();
    expect(talkAction(s, 'smith')).toBe('handIn');
  });
});

describe('meeting an ask', () => {
  it('an event before the beat is taken on does not count, and only the beat\'s own event does', () => {
    const s = fresh();
    expect(onEvent(s, 'kill')).toBe(s);
    const taken = accept(s);
    expect(onEvent(taken, 'buy'), 'a purchase meets the gate').toBe(taken);
    expect(onEvent(taken, 'world', { litShrines: ['1_1'] }), 'the world meets the gate').toBe(taken);
    expect(onEvent(taken, 'kill').done).toBe(true);
  });
  it('the shrine beat taken with a shrine already lit is met at once; with none, a lit one meets it', () => {
    const at = { index: 3, accepted: false, done: false };
    expect(accept(at, { litShrines: ['2_3'] }).done).toBe(true);
    const taken = accept(at, { litShrines: [] });
    expect(taken.done).toBe(false);
    expect(onEvent(taken, 'world', { litShrines: [] })).toBe(taken);
    expect(onEvent(taken, 'world', { litShrines: ['2_3'] }).done).toBe(true);
  });
  it('the dragon beat stands on a slain dragon', () => {
    const taken = accept({ index: 5, accepted: false, done: false }, { bossDefeated: false });
    expect(onEvent(taken, 'world', { bossDefeated: false })).toBe(taken);
    expect(onEvent(taken, 'world', { bossDefeated: true }).done).toBe(true);
  });
  it('the gate counts a hostile the player slew, never a boar, a villager or an ally\'s kill', () => {
    expect(isGateKill('zombie', 'player')).toBe(true);
    expect(isGateKill('pig', 'player')).toBe(false);
    expect(isGateKill('villager', 'player')).toBe(false);
    expect(isGateKill('zombie', 'ally')).toBe(false);
    expect(isGateKill('nonesuch', 'player')).toBe(false);
  });
});

describe('a saved record', () => {
  it('a fresh world starts at the gate; a save from before the spine with first_blood claimed starts at the Forge', () => {
    expect(sanitizeSpine(undefined)).toEqual({ index: 0, accepted: false, done: false });
    expect(sanitizeSpine(null, ['first_blood', 'miner'])).toEqual({ index: 1, accepted: false, done: false });
    expect(sanitizeSpine(null, ['miner'])).toEqual({ index: 0, accepted: false, done: false });
  });
  it('a record mid-story keeps its place; junk starts over; done without taken is not done', () => {
    expect(sanitizeSpine({ index: 2, accepted: true, done: false })).toEqual({ index: 2, accepted: true, done: false });
    expect(sanitizeSpine({ index: 6, accepted: true, done: true })).toEqual({ index: 6, accepted: false, done: false });
    for (const junk of [{ index: 7 }, { index: -1 }, { index: 1.5 }, { index: '2' }, 5, 'x']) {
      expect(sanitizeSpine(junk), JSON.stringify(junk)).toEqual({ index: 0, accepted: false, done: false });
    }
    expect(sanitizeSpine({ index: 2, accepted: false, done: true })).toEqual({ index: 2, accepted: false, done: false });
  });
});
