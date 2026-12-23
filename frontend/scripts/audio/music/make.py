#!/usr/bin/env python3
"""Every seed of every song in songs.json, as 48 kHz WAV. README.md has the how."""
import json, os, sys, time
import soundfile as sf
import torch
from diffusers import AceStepPipeline

songs, model, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
pipe = AceStepPipeline.from_pretrained(model, torch_dtype=torch.bfloat16)
pipe.vae.to(torch.float32)


def decode(z, step=250, side=25):
    """The whole song through the VAE at once needs more memory than a small machine has: windows, with a second of context."""
    n, hop, parts = z.shape[-1], None, []
    for i in range(0, n, step):
        a, b = max(0, i - side), min(n, i + step + side)
        with torch.inference_mode():
            x = pipe.vae.decode(z[:, :, a:b].float()).sample[0]
        hop = hop or x.shape[-1] // (b - a)
        parts.append(x[:, (i - a) * hop:(min(n, i + step) - a) * hop].clone())
    return torch.cat(parts, -1)


for name, song in json.load(open(songs)).items():
    for seed in song['seeds']:
        path, t = os.path.join(out, f'{name}-{seed}.wav'), time.time()
        if os.path.exists(path):
            continue
        z = pipe(prompt=song['text'], lyrics='[Instrumental]', audio_duration=float(song['seconds']), bpm=song['bpm'], keyscale=song['key'], timesignature='4',
                 generator=torch.Generator('cpu').manual_seed(seed), output_type='latent').audios
        x = decode(z.transpose(1, 2))
        sf.write(path, (x / max(1, x.abs().max())).numpy().T, 48000)
        print(name, seed, round(time.time() - t), 's', flush=True)
