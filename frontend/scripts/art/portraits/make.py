"""The Field Guide's portraits, src/ui/creatures/<id>.webp, drawn from the models themselves: python3 scripts/art/portraits/make.py from
frontend/ (needs Pillow and numpy), after a creature's model changes."""
import os
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

APP, SIDE = Path(__file__).resolve().parents[3], 288
ids = re.findall(r"'(\w+)'", (APP / 'src/game/creatureIds.ts').read_text().split('CREATURE_TYPES', 1)[1])
over = {}
with tempfile.TemporaryDirectory() as tmp:
    for name, behind in (('black', '#000000'), ('white', '#ffffff')):
        out = f'{tmp}/{name}.png'
        subprocess.run(['node', 'scripts/dev/draw.mjs', 'scripts/art/portraits/creatures.tsx', '--out', out, '--size', f'{SIDE * 7}x{SIDE * 4}'],
                       cwd=APP, env={**os.environ, 'BEHIND': behind}, check=True)
        over[name] = np.asarray(Image.open(out).convert('RGB'), float) / 255
    # What is behind shows through by as much as the two pictures differ.
    alpha = np.clip(1 - (over['white'] - over['black']).mean(2), 0, 1)
    alpha = np.clip((alpha - .02) / .96, 0, 1)
    colour = np.clip(over['black'] / np.maximum(alpha, 1e-3)[..., None], 0, 1)
    sheet = Image.fromarray((np.dstack([colour, alpha]) * 255 + .5).astype(np.uint8), 'RGBA')
to = APP / 'src/ui/creatures'
to.mkdir(exist_ok=True)
for i, who in enumerate(ids):
    x, y = i % 7 * SIDE, i // 7 * SIDE
    sheet.crop((x, y, x + SIDE, y + SIDE)).save(to / f'{who}.webp', quality=86, method=6)
print(len(ids), 'portraits,', sum(p.stat().st_size for p in to.glob('*.webp')) // 1024, 'KB')
