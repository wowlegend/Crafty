import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { den } from '../game/bossCombat.ts';
import { FIGHT_LINGER_MS, MUSIC, countHunters, fightSize, musicAhead, musicScene } from './musicScene.js';

describe('which music plays', () => {
  it('puts a boss over a fight, a fight over a place, a place over the hour', () => {
    expect(musicScene({ bossActive: true, fightSize: 2, missionHere: 'bell', isDay: true }).track).toBe('boss');
    expect(musicScene({ fightSize: 1, missionHere: 'bell', isDay: true }).track).toBe('fight');
    expect(musicScene({ missionHere: 'bell', isDay: true }).track).toBe('temple');
    expect(musicScene({ missionHere: null, isDay: false }).track).toBe('night');
    expect(musicScene({ endingPending: true, bossActive: true, fightSize: 3, isDay: false }), 'the ending over them all').toEqual({ track: 'day', level: 1 });
    // At the wheel of the ship: the shanty was made for it, and no mission is called 'pirate'.
    expect(musicScene({ missionHere: null, shipState: 'wheel', isDay: true }).track).toBe('pirate');
    expect(musicScene({ missionHere: null, shipState: 'near', isDay: true }).track).toBe('day');
  });

  it('the dragon\'s is for whoever is at its fight, not for a friend who digs at home', () => {
    Object.assign(den, { x: 725, z: 725 });
    const at = (x, z) => musicScene({ bossActive: true, missionHere: null, isDay: true, playerPosition: { x, y: 60, z } }).track;
    expect([at(700, 800), at(0, 0)]).toEqual(['boss', 'day']);
    Object.assign(den, { x: 0, z: 0 });
  });

  // 600 KB that began to come when they were wanted: the entrance played over nothing.
  it('is on its way before the player is there', () => {
    const lair = { x: 725, z: 725 }, from = (x, over = {}, nearing = []) => musicAhead({ playerPosition: { x, y: 60, z: x }, ...over }, nearing, lair);
    expect(from(0)).toEqual([]);
    expect(from(600)).toEqual(['boss']);
    expect(from(0, {}, ['bell'])).toEqual(['temple', 'boss']);
    expect(from(0, { shipState: 'board' })).toEqual(['pirate']);
  });

  it('has a file for every scene', () => {
    for (const url of Object.values(MUSIC)) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
  });

  it('counts only what hunts the player, close by', () => {
    const at = (x, over) => ({ health: 5, isAggro: true, position: { x, z: 0 }, ...over });
    expect(countHunters([at(3), at(4), at(5), at(6)], 0, 0)).toBe(3);
    expect(countHunters([at(3), at(4, { missionBoss: true })], 0, 0)).toBe(4);
    expect(musicScene({ fightSize: 4, isDay: true }).track).toBe('boss');
    expect(countHunters([at(3), at(60), at(3, { isAggro: false }), at(3, { health: 0 }), at(3, { passive: true })], 0, 0)).toBe(1);
  });

  it('plays on between two kills and stops once the fight is over', () => {
    const mem = { size: 0, at: -Infinity };
    expect(fightSize(mem, 3, 1000)).toBe(3);
    expect(fightSize(mem, 1, 2000)).toBe(3);
    expect(fightSize(mem, 0, 2000 + FIGHT_LINGER_MS - 1)).toBe(3);
    expect(fightSize(mem, 0, 2000 + FIGHT_LINGER_MS)).toBe(0);
    expect(fightSize(mem, 1, 60000)).toBe(1);
  });
});
