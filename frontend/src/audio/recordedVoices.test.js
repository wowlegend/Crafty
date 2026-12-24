import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from './sfxManifest.json';
import { loadRecordedVoices, trimLead } from './recordedVoices.js';

const BANK = new URL('./bank.bin', import.meta.url);
const buffer = (samples, sampleRate = 48000) => ({ sampleRate, length: samples.length, getChannelData: () => samples });
const ctx = (decode) => ({ decodeAudioData: decode, createBuffer: (_, n, rate) => buffer(new Float32Array(n), rate) });
const served = (bytes) => async () => ({ ok: true, arrayBuffer: async () => bytes });
const file = () => { const b = readFileSync(BANK); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

describe('the recorded bank', () => {
  it('is the file its manifest describes: every take starts on an MP3 frame and they fill it', () => {
    const b = readFileSync(BANK);
    let end = 0;
    for (const [at, length] of Object.values(manifest.voices).flat()) {
      expect(at).toBe(end);
      expect(b[at] === 0xff && (b[at + 1] & 0xe0) === 0xe0).toBe(true);
      end = at + length;
    }
    expect(end).toBe(statSync(BANK).size);
    expect(statSync(BANK).size).toBeLessThan(1_250_000); // one picture's worth, fetched after the first tap while the synth voices play
  });

  it('puts every sound in the live bank over the synth voice, a short one with its first take out', async () => {
    const sounds = { swing: 'synth' };
    const n = await loadRecordedVoices(ctx(async () => buffer(new Float32Array(480).fill(0.5))), sounds, { get: served(file()) });
    expect(n).toBe(Object.keys(manifest.voices).length);
    expect([sounds.swing.takes.length, sounds.roar.takes.length]).toEqual([1, 0]);
    await sounds.swing.heard();
    expect(sounds.swing.takes).toHaveLength(manifest.voices.swing.length);
  });

  it('leaves the synth voices playing when the file is missing, is another file, or a voice does not decode', async () => {
    const sounds = { swing: 'synth', slam: 'synth' };
    expect(await loadRecordedVoices(ctx(), sounds, { get: async () => ({ ok: false }) })).toBe(0);
    expect(await loadRecordedVoices(ctx(), sounds, { get: served(new ArrayBuffer(10)) })).toBe(0);
    const [slamAt] = manifest.voices.slam[0];
    const whole = file();
    const slam = new Uint8Array(whole).slice(slamAt, slamAt + 40).join();
    await loadRecordedVoices(ctx(async (b) => {
      if (new Uint8Array(b).slice(0, 40).join() === slam) throw new Error('no');
      return buffer(new Float32Array(480).fill(0.5));
    }), sounds, { get: served(whole) });
    await Promise.all([sounds.slam.heard(), sounds.swing.heard()]);
    expect(sounds.slam.takes).toHaveLength(manifest.voices.slam.length - 1);
    expect(sounds.swing.takes).toHaveLength(manifest.voices.swing.length);
  });

  it('starts a take on its onset when the decoder left silence in front', () => {
    const x = new Float32Array(4800); x.fill(0.4, 1200);
    expect(trimLead(ctx(), buffer(x)).length).toBe(3600);
    const prompt = buffer(new Float32Array(100).fill(0.4));
    expect(trimLead(ctx(), prompt)).toBe(prompt);
  });
});
