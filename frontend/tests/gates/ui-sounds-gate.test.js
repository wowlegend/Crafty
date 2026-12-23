import { describe, it, expect } from 'vitest';
import { VOICES } from '../../src/audio/synthVoices.js';

describe('UI panel-open/close foley is wired', () => {
  it('the uiOpen/uiClose voices are registered', () => {
    expect(typeof VOICES.uiOpen).toBe('function');
    expect(typeof VOICES.uiClose).toBe('function');
  });
});
