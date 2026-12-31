"""Cut the drawn sheets of suits into the bag's pictures, with nothing behind them: python3 suits.py black.png white.png"""
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

APP = Path(__file__).resolve().parents[3]
rows = [re.findall(r"'([^']+)'", r) for r in re.findall(r"^  (?:\w+): \[('[^\]]+)\],$", (APP / 'src/game/sets.ts').read_text(), re.M)]
assert [len(r) for r in rows] == [4, 4, 4], rows
black, white = (np.asarray(Image.open(p).convert('RGB'), float) for p in sys.argv[1:3])
nothing = (white[0, 0] - black[0, 0]).mean()
a = np.clip(1 - (white - black).mean(2) / nothing, 0, 1)
rgb = np.clip((black - black[0, 0] * (1 - a[..., None])) / np.maximum(a[..., None], 0.02), 0, 255)
sheet = Image.fromarray(np.dstack([rgb, a * 255]).round().astype(np.uint8), 'RGBA')
h = sheet.height // 3
for y, row in enumerate(rows):
    for x, item in enumerate(row):
        sheet.crop((x * h, y * h, x * h + h, y * h + h)).resize((256, 256), Image.LANCZOS).save(APP / 'src/ui/arms' / f"{item.lower().replace(' ', '-')}.webp", quality=84)
