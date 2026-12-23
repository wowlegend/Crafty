import { describe, it, expect } from 'vitest';
import { existsSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

// Music overhaul (2026-06-14): ElevenLabs-generated tracks replace the procedural pad/arp Kevin disliked.
// MusicPlayer plays day/night tracks (capture-safe, musicEnabled-gated); the procedural music is muted via
// SoundManager PROC_MUSIC_GAIN=0 while the biome-ambience wind bed stays. (Ear-check owed to Kevin.)
const __dir = dirname(fileURLToPath(import.meta.url));
const asset = (p) => resolve(__dir, '../../public', p);

describe('music overhaul', () => {
  it('the day + night + boss track assets exist and are non-trivial audio', () => {
    for (const f of ['music/day.mp3', 'music/night.mp3', 'music/boss.mp3']) {
      expect(existsSync(asset(f)), `${f} missing`).toBe(true);
      expect(statSync(asset(f)).size).toBeGreaterThan(50000); // real audio, not an empty/error file
    }
  });
});
