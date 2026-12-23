#!/usr/bin/env python3
"""The chosen take of each song, cut to a loop nobody hears the join of, at its loudness, as Opus. README.md has the how."""
import json, os, re, subprocess, sys
import librosa
import numpy as np
import soundfile as sf

HOP, RATE = 512, 22050
FRAMES = RATE / HOP


def loop(path, bpm, shortest=36, longest=90, fade=.8):
    y, sr = sf.read(path, always_2d=True)
    mono = y.mean(1)
    m = librosa.resample(mono, orig_sr=sr, target_sr=RATE)
    chroma = librosa.feature.chroma_cqt(y=m, sr=RATE, hop_length=HOP)
    mel = librosa.power_to_db(librosa.feature.melspectrogram(y=m, sr=RATE, hop_length=HOP, n_mels=48))
    onsets = librosa.onset.onset_strength(y=m, sr=RATE, hop_length=HOP)
    tempo, beats = librosa.beat.beat_track(onset_envelope=onsets, sr=RATE, hop_length=HOP, start_bpm=bpm, tightness=200)
    tempo, n = float(np.atleast_1d(tempo)[0]), min(chroma.shape[1], mel.shape[1])
    f, w = np.vstack([chroma[:, :n] * 1.2, (mel[:, :n] - mel.mean()) / mel.std() / np.sqrt(8)]), int(3 * FRAMES)
    beats, pairs = beats[beats > int(FRAMES)], []
    for i in beats[:28]:
        for j in beats[::-1]:
            seconds = (j - i) / FRAMES
            if seconds < shortest:
                break
            if seconds > longest or j + w >= n - int(.5 * FRAMES):
                continue
            unlike = float(np.sqrt(((f[:, i - 6:i + w] - f[:, j - 6:j + w]) ** 2).mean()))
            pairs.append((unlike + (0 if round(seconds * tempo / 60) % 4 == 0 else .15) - seconds * .002, i, j, unlike))
    _, i, j, join = min(pairs)
    a, b = int(i / FRAMES * sr), int(j / FRAMES * sr)
    # The beat grid is 23 ms coarse: slide the end until the two waves lie on each other.
    k, s = int(.03 * sr), mono[a:a + 8192]
    slides = range(-k, k, 4)
    b += slides[int(np.argmax([np.dot(s, mono[b + u:b + u + 8192]) / (np.linalg.norm(mono[b + u:b + u + 8192]) + 1e-9) for u in slides]))]
    x, n = y[a:b].copy(), min(a, int(fade * sr))
    t = np.linspace(0, np.pi / 2, n)[:, None]
    # Two waves that lie on each other add up as levels, two strangers as powers: between the two by how alike they are.
    like = max(0, float(np.corrcoef(y[b - n:b, 0], y[a - n:a, 0])[0, 1]))
    x[-n:] = (x[-n:] * np.cos(t) + y[a - n:a] * np.sin(t)) / (1 + like * (np.cos(t) + np.sin(t) - 1))
    print(f'{os.path.basename(path)}: {tempo:.0f} bpm, {len(x) / sr:.1f} s from {a / sr:.1f}, join {join:.2f} against a median of {np.median([p[3] for p in pairs]):.2f}')
    return x, sr


def main():
    songs, takes, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    for name, song in json.load(open(songs)).items():
        if song['plays'] is None:
            continue
        x, sr = loop(os.path.join(takes, f"{name}-{song['plays']}.wav"), song['bpm'])
        wav = os.path.join(takes, f'{name}.loop.wav')
        sf.write(wav, x, sr)
        said = subprocess.run(['ffmpeg', '-hide_banner', '-i', wav, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
        gain = song['loudness'] - float(re.findall(r'I:\s+(-?[\d.]+) LUFS', said)[-1])
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', f'volume={gain}dB,alimiter=limit=0.94:level=false:latency=true', '-c:a', 'libopus', '-b:a', '80k',
                        '-map_metadata', '-1', '-fflags', '+bitexact', os.path.join(out, f'{name}.ogg')], check=True)


if __name__ == '__main__':
    main()
