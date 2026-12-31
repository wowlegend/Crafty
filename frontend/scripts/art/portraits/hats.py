"""Cut the drawn sheets of hats into the menu's pictures, with nothing behind them: python3 hats.py black.png white.png [styles]"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

APP = Path(__file__).resolve().parents[3]
STYLES = sys.argv[3:] == ['styles']
OUT = APP / 'src/ui' / ('styles' if STYLES else 'hats')
OUT.mkdir(exist_ok=True)
IDS = re.findall(r"\{ id: '(\w+)', suit: '\w", (APP / 'src/game/armour.ts').read_text())
if STYLES:
    IDS = ['own'] + re.findall(r"'(\w+)'", re.search(r'STYLES = \[(.*?)\]', (APP / 'src/game/looks.ts').read_text())[1])
black, white = (np.asarray(Image.open(p).convert('RGB'), float) for p in sys.argv[1:3])
nothing = (white[0, 0] - black[0, 0]).mean()
a = np.clip(1 - (white - black).mean(2) / nothing, 0, 1)
rgb = np.clip((black - black[0, 0] * (1 - a[..., None])) / np.maximum(a[..., None], 0.02), 0, 255)
sheet = Image.fromarray(np.dstack([rgb, a * 255]).round().astype(np.uint8), 'RGBA')
h = sheet.height
for i, hat in enumerate(IDS):
    sheet.crop((i * h, 0, i * h + h, h)).resize((160, 160), Image.LANCZOS).save(OUT / f'{hat}.webp', quality=86)
