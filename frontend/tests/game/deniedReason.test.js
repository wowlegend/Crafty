import { describe, it, expect } from 'vitest';
import { deniedReason } from '../../src/game/deniedReason.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';

describe('deniedReason — denial toast copy', () => {
  it('no-mana names the resource', () => {
    expect(deniedReason('no-mana')).toBe('Not enough mana');
  });
  it('what comes later says at which level', () => {
    expect(deniedReason('element-shut', 5)).toBe('This element comes at level 5');
    expect(deniedReason('bind-shut', 4)).toBe('Binding monsters comes at level 4');
  });
  it('no-ember says the fire is not full, in the player\'s language', () => {
    try {
      useGameStore.setState({ locale: 'en' });
      expect(deniedReason('no-ember')).toBe('Your fire is not full yet');
      useGameStore.setState({ locale: 'zh-CN' });
      expect(deniedReason('no-ember')).toBe('火焰还没有满');
    } finally {
      useGameStore.setState({ locale: 'en' });
    }
  });
  it('an unknown kind returns a safe generic (never empty)', () => {
    expect(deniedReason('whatever')).toBe("You can't do that yet");
    expect(deniedReason().length).toBeGreaterThan(0);
  });
});
