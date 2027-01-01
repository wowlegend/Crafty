#!/usr/bin/env python3
"""Bake the fight's sound bank: short grains of recorded sound that src/audio/fightSound.ts builds every swing, blow and fall of.

  python3 scripts/audio/bake-fight.py <recordings> . [folder for WAV copies]      (from frontend/; numpy, scipy, soundfile, ffmpeg)
  ONLY=husk: python3 scripts/audio/bake-fight.py <recordings> .                    (the grains whose names begin so; the rest stay as they lie in the bank)

fight-takes.json is the bank: for each grain its level and its takes, and for each take its layers, cut out of the recordings
listed under `sources` (CC0, from Freesound and OpenGameArt; earshot is MIT). `shard` is where a Freesound one sits in the open copy at
huggingface.co/datasets/benjamin-paine/freesound-laion-640k: file, row group, row. <recordings> holds each source as <key>.<any
audio extension>, but for what begins with `made_`, which lies in made/ (cut-voices.py). To change a sound, change its layers there and bake again.

A grain is Opus, not MP3: an MP3 frame smears a hit backwards over the silence before it, and the first 5 ms are the hit.
A level is the loudest 100 ms, K-weighted, in dB, as in bake-sfx.py.
"""
import glob, importlib.util, json, os, subprocess, sys
import numpy as np, soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('sfx', os.path.join(HERE, 'bake-sfx.py'))
sfx = importlib.util.module_from_spec(spec); spec.loader.exec_module(sfx)
import banks

_files = {}
def recording(folder, key):
    if key not in _files:
        at = os.path.join(HERE, 'made', key[5:]) if key.startswith('made_') else os.path.join(folder, key)
        p = next(iter(glob.glob(glob.escape(at) + '.*')), None)
        if not p: raise SystemExit(f'no recording {key} in {folder}')
        try: x, r = sf.read(p, always_2d=True, dtype='float32')
        except Exception:
            raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
            x, r = np.frombuffer(raw, 'f4')[:, None], SR
        x = x[:, np.argmax((x ** 2).sum(0))]  # the louder channel: a sum of two microphones smears the onset
        if r != SR:
            g = np.gcd(r, SR); x = resample_poly(x, SR // g, r // g)
        _files[key] = sosfilt(butter(2, 30, 'hp', fs=SR, output='sos'), x).astype('f8')
    return _files[key]

def layer(folder, src, start, len, gain=0, at=0, rate=1, hp=0, lp=0, skip=0, fin=0, fade=None, rev=0, bell=0, snap=0, tail=0, drive=0):
    """One layer, its peak at `gain` dB. `skip` leaves out the strike and `fin` fades in, to have only the ring.
    `bell` puts the loudest moment of a rush of air at that part of its length: a swing comes, passes and is gone.
    `snap` lifts the first 7 ms by that many dB and `tail` lets the rest die with that time constant: a strike, then nothing in
    its way. `drive` presses it into itself, which adds the overtones a small speaker can play when it has no low end."""
    a = int((start + skip) * SR); n = int(len * SR)
    y = recording(folder, src)[a:a + n].copy()
    if rate != 1: y = resample_poly(y, 100, round(100 * rate))
    if hp: y = sosfilt(butter(2, hp, 'hp', fs=SR, output='sos'), y)
    if lp: y = sosfilt(butter(2, lp, 'lp', fs=SR, output='sos'), y)
    f = min(y.size // 2, int((fade or max(.03, min(.25, len * .45))) * SR))
    y[-f:] *= np.linspace(1, 0, f) ** 1.6
    f = max(8, int(fin * SR)); y[:f] *= np.linspace(0, 1, f)
    if rev: y = y[::-1]
    if bell:
        t = np.linspace(0, 1, y.size); y = y * np.exp(-(((t - bell) / np.where(t < bell, bell * .5, (1 - bell) * .42)) ** 2) * 1.3)
    t = np.arange(y.size) / SR
    if snap: y = y * (1 + (10 ** (snap / 20) - 1) * np.exp(-t / .007))
    if tail: y = y * np.exp(-np.maximum(0, t - .012) / tail)
    if drive: y = np.tanh(y / (np.abs(y).max() + 1e-9) * drive)
    y *= 10 ** (gain / 20) / (np.abs(y).max() + 1e-9)
    return np.r_[np.zeros(int(at * SR)), y]

def tone(tone, gain=0, at=0):
    """A struck skin: a tone that falls from f0 to f1 Hz with time constant `fall`, dies with `tail` and is driven for its overtones.
    Low, it is the ground under a hit. At 150 to 500 Hz it is the weight of one where a phone's speaker can play it."""
    f0, f1, fall, tail, drive = tone
    t = np.arange(int(tail * 5 * SR)) / SR
    y = np.tanh(np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / fall)) / SR) * np.exp(-t / tail) * drive) / np.tanh(drive)
    y[:48] *= np.linspace(0, 1, 48)
    n = y.size // 5; y[-n:] *= np.linspace(1, 0, n)
    return np.r_[np.zeros(int(at * SR)), y * 10 ** (gain / 20)]

def render(folder, take):
    parts = [tone(**l) if 'tone' in l else layer(folder, **l) for l in take]
    y = np.zeros(max(p.size for p in parts))
    for p in parts: y[:p.size] += p
    return y

def main(folder, app, wavs=None):
    spec = json.load(open(os.path.join(HERE, 'fight-takes.json')))
    only, grains = os.environ.get('ONLY'), spec['grains']
    bank, voices = banks.lies(app, 'fight') if only else (b'', {})
    for name, g in grains.items():
        if only and not name.startswith(only): continue
        voices[name] = []
        for i, take in enumerate(g['takes']):
            y = render(folder, take)
            y = y * 10 ** ((g['level'] - sfx.k_level(y)) / 20)
            # Soft ceiling at -1 dBFS. The hardest cracks lean on it, which is what makes them hard.
            over = np.abs(y) > .62
            y[over] = np.sign(y[over]) * (.62 + .27 * np.tanh((np.abs(y[over]) - .62) / .27))
            if wavs:
                os.makedirs(wavs, exist_ok=True); sf.write(os.path.join(wavs, f"{name.replace(':', '_')}-{i + 1}.wav"), y, SR, subtype='PCM_16')
            ogg = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libopus', '-b:a', '72k', '-frame_duration', '20',
                                  '-application', 'audio', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags', '+bitexact', '-f', 'ogg', '-'], input=y.astype('f4').tobytes(), capture_output=True, check=True).stdout
            voices[name].append([len(bank), len(ogg)]); bank += ogg
    banks.lay(app, 'fight', bank, voices)
    print(len(bank), 'bytes', sum(map(len, voices.values())), 'takes', len(voices), 'grains')

if __name__ == '__main__': main(*sys.argv[1:])
