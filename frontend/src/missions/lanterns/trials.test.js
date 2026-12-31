import { describe, expect, it } from 'vitest';
import { roadOf, SONG, songOf } from './rules.ts';
import { singerAt } from './shape.ts';
import { TRIALS } from './trials.ts';

describe('the stones that sing', () => {
  it('are answered by striking them as they sang, and begin a song again at a wrong one', () => {
    let now = 0;
    const isle = roadOf(20818).steps[2][1], w = { isle, at: 2, now: () => now, spot: (p) => ({ x: p.x, y: 0, z: p.z }), sound() {} }, going = TRIALS.song(w);
    const strike = (i) => { const p = singerAt(i, SONG.stones); return going.used({ x: p.x, h: 0, z: p.z + 1 }); };
    const listen = () => { for (let k = 0; k < 400 && going.view().line !== 'lanterns.song.answer'; k++) { now += 50; going.frame(0.05); } expect(going.view().line).toBe('lanterns.song.answer'); };
    listen();
    strike((songOf(isle, 0)[0] + 1) % SONG.stones);
    expect(going.view().line).toBe('lanterns.song.listen');
    SONG.rounds.forEach((n, round) => { listen(); expect(going.tick()).toBe(false); for (const i of songOf(isle, round)) { expect(strike(i)).toBe(true); now += 200; } });
    expect(going.tick()).toBe(true);
  });
});
