import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import first from './sfxManifest.json';
import later from './sfxManifestLater.json';
import { loadRecordedVoices, trimLead } from './recordedVoices.js';

const BANKS = [['bank', first, false], ['bankLater', later, true]].map(([name, manifest, rest]) => ({ at: new URL(`./${name}.bin`, import.meta.url), manifest, rest }));
const buffer = (samples, sampleRate = 48000) => ({ sampleRate, length: samples.length, getChannelData: () => samples });
const ctx = (decode) => ({ decodeAudioData: decode, createBuffer: (_, n, rate) => buffer(new Float32Array(n), rate) });
const served = (bytes) => async () => ({ ok: true, arrayBuffer: async () => bytes });
const file = (at = BANKS[0].at) => { const b = readFileSync(at); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

describe('the recorded bank', () => {
  it('is the two files their manifests describe: every take starts on an MP3 frame and they fill them, and no voice is in both', () => {
    for (const { at: bank, manifest } of BANKS) {
      const b = readFileSync(bank);
      let end = 0;
      for (const [at, length] of Object.values(manifest.voices).flat()) {
        expect(at).toBe(end);
        expect(b[at] === 0xff && (b[at + 1] & 0xe0) === 0xe0).toBe(true);
        end = at + length;
      }
      expect(end).toBe(statSync(bank).size);
    }
    expect(Object.keys(first.voices).filter((name) => name in later.voices)).toEqual([]);
    expect(statSync(BANKS[0].at).size, 'before a first blow a megabyte loses players').toBeLessThan(500_000);
  });

  it('puts every sound in the live bank, a short one with its first take out', async () => {
    const sounds = { swing: 'synth' }, loud = ctx(async () => buffer(new Float32Array(480).fill(0.5)));
    for (const { at, manifest, rest } of BANKS) expect(await loadRecordedVoices(loud, sounds, { get: served(file(at)), rest })).toBe(Object.keys(manifest.voices).length);
    expect([sounds.swing.takes.length, sounds.roar.takes.length]).toEqual([1, 0]);
    await sounds.swing.heard();
    expect(sounds.swing.takes).toHaveLength(first.voices.swing.length);
  });

  it('says that it is to be asked for again when the file is missing or another file, and does without a take that does not decode', async () => {
    const sounds = { swing: 'synth', slam: 'synth' };
    expect(await loadRecordedVoices(ctx(), sounds, { get: async () => ({ ok: false }) })).toBe(0);
    expect(await loadRecordedVoices(ctx(), sounds, { get: served(new ArrayBuffer(10)) })).toBe(0);
    const [slamAt] = first.voices.slam[0];
    const whole = file();
    const slam = new Uint8Array(whole).slice(slamAt, slamAt + 40).join();
    await loadRecordedVoices(ctx(async (b) => {
      if (new Uint8Array(b).slice(0, 40).join() === slam) throw new Error('no');
      return buffer(new Float32Array(480).fill(0.5));
    }), sounds, { get: served(whole) });
    await Promise.all([sounds.slam.heard(), sounds.swing.heard()]);
    expect(sounds.slam.takes).toHaveLength(first.voices.slam.length - 1);
    expect(sounds.swing.takes).toHaveLength(first.voices.swing.length);
  });

  it('starts a take on its onset when the decoder left silence in front', () => {
    const x = new Float32Array(4800); x.fill(0.4, 1200);
    expect(trimLead(ctx(), buffer(x)).length).toBe(3600);
    const prompt = buffer(new Float32Array(100).fill(0.4));
    expect(trimLead(ctx(), prompt)).toBe(prompt);
  });
});
