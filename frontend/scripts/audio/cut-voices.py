#!/usr/bin/env python3
"""Cuts the voices nobody recorded whole (a dragon, a stone giant, a dead man's groan, a great bell) out of real recordings that are in the public domain.

  python3 scripts/audio/cut-voices.py <recordings> [voice ...]      (from frontend/; numpy, scipy, soundfile, ffmpeg)

made/made.json has each take's layers: a Freesound recording, where the cut begins and how long it lasts (s), at what rate it is played, how hard it is driven, and
where it is laid. <recordings> holds each as <id>.wav. All are in FSD50K, a free copy of which has every clip by itself:
  https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/<dev|eval>/<id>.wav
A take is saved beside made.json, and bake-sfx.py and bake-fight.py lay it in the game's banks. To make a voice anew change its layers and run both.
"""
import json, os, subprocess, sys
from fractions import Fraction
import numpy as np
from scipy.signal import butter, resample_poly, sosfilt

SR = 48000
MADE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'made')
_files = {}


def recording(folder, key):
    if key not in _files:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(folder, f'{key}.wav'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        _files[key] = np.frombuffer(raw, np.float32).astype(np.float64)
    return _files[key]


def layer(folder, id, start, len, rate=1, drive=0, hp=35, lp=0, fade=.15, **_):
    """One cut. Played slower it is lower and longer: a small dog's throat at six tenths of its pace is a great hound's. `drive` presses it into itself, which roughens it."""
    a = recording(folder, id)[int(start * SR):int((start + len * rate) * SR)]
    r = Fraction(rate).limit_denominator(40)
    a = sosfilt(butter(2, hp, 'highpass', fs=SR, output='sos'), resample_poly(a, r.denominator, r.numerator))
    if lp: a = sosfilt(butter(2, lp, 'lowpass', fs=SR, output='sos'), a)
    a = a / (np.abs(a).max() + 1e-9)
    if drive: a = np.tanh(a * (1 + drive)) / np.tanh(1 + drive)
    n, m = int(.004 * SR), min(a.size // 2, int(fade * SR))
    a[:n] *= np.linspace(0, 1, n)
    a[-m:] *= np.cos(np.linspace(0, np.pi / 2, m)) ** 2
    return a


def take(folder, layers):
    parts = [(layer(folder, **o), int(o.get('at', 0) * SR), 10 ** (o.get('gain', 0) / 20)) for o in layers]
    y = np.zeros(max(p.size + at for p, at, _ in parts))
    for p, at, gain in parts: y[at:at + p.size] += p * gain
    return y / (np.abs(y).max() + 1e-9) * .9


if __name__ == '__main__':
    folder, only = sys.argv[1], sys.argv[2:]
    for name, made in json.load(open(os.path.join(MADE, 'made.json')))['sounds'].items():
        if only and name.rsplit('-', 1)[0] not in only: continue
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', '-bitexact', '-map_metadata', '-1', os.path.join(MADE, name + '.mp3')],
                       input=take(folder, made['layers']).astype(np.float32).tobytes(), check=True)
        print(name)
