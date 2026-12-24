"""The Field Guide's portraits, src/ui/creatures/<id>.webp, drawn from the models themselves: python3 scripts/art/portraits/make.py from
frontend/ (needs Pillow and numpy), after a creature's model changes; with `squad` behind it, those of the monsters that can follow the
player and of what two of them become (game/hybrids.ts)."""
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

APP, SIDE = Path(__file__).resolve().parents[3], 288
SQUAD = 'squad' in sys.argv[1:]
read = lambda f: (APP / 'src' / f).read_text()
if SQUAD:
    table = re.search(r'MOB_MODEL_URLS[^{]*\{(.*?)\};', read('render/characterModels.ts'), re.S)[1]
    ids = re.findall(r'(\w+): \w+Url', table) + re.findall(r'(\w+): \w+Url', re.search(r'HYBRID_MODEL_URLS[^{]*\{(.*?)\};', read('render/characterModels.ts'), re.S)[1])
else:
    ids = re.findall(r"'(\w+)'", read('game/creatureIds.ts').split('CREATURE_TYPES', 1)[1].split(']', 1)[0])
rows = -(-len(ids) // 7)
over = {}
with tempfile.TemporaryDirectory() as tmp:
    for name, behind in (('black', '#000000'), ('white', '#ffffff')):
        out = f'{tmp}/{name}.png'
        subprocess.run(['node', 'scripts/dev/draw.mjs', 'scripts/art/portraits/creatures.tsx', '--out', out, '--size', f'{SIDE * 7}x{SIDE * rows}'],
                       cwd=APP, env={**os.environ, 'BEHIND': behind, 'CAST': 'squad' if SQUAD else ''}, check=True)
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
