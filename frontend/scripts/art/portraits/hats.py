"""Cut the drawn sheets of hats into the menu's pictures, with nothing behind them: python3 hats.py black.png white.png [styles|steps|dances]"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

APP = Path(__file__).resolve().parents[3]
WHAT = sys.argv[3] if sys.argv[3:] else 'hats'
OUT = APP / 'src/ui' / WHAT
OUT.mkdir(exist_ok=True)
IDS = re.findall(r"\{ id: '(\w+)', suit: '\w", (APP / 'src/game/armour.ts').read_text())
if WHAT == 'steps':
    IDS = re.findall(r"\{ id: '(\w+)'", re.search(r'STEPS = \[(.*?)\] as const', (APP / 'src/game/looks.ts').read_text(), re.S)[1])
if WHAT == 'dances':
    IDS = re.findall(r"\{ id: '(\w+)'", (APP / 'src/game/dances.ts').read_text())
if WHAT == 'styles':
    IDS = ['own'] + re.findall(r"'(\w+)'", re.search(r'STYLES = \[(.*?)\]', (APP / 'src/game/looks.ts').read_text())[1])
black, white = (np.asarray(Image.open(p).convert('RGB'), float) for p in sys.argv[1:3])
nothing = (white[0, 0] - black[0, 0]).mean()
a = np.clip(1 - (white - black).mean(2) / nothing, 0, 1)
rgb = np.clip((black - black[0, 0] * (1 - a[..., None])) / np.maximum(a[..., None], 0.02), 0, 255)
sheet = Image.fromarray(np.dstack([rgb, a * 255]).round().astype(np.uint8), 'RGBA')
h = sheet.height
for i, hat in enumerate(IDS):
    sheet.crop((i * h, 0, i * h + h, h)).resize((160, 160), Image.LANCZOS).save(OUT / f'{hat}.webp', quality=86)
