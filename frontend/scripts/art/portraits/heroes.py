"""Cut the drawn sheet of heroes into the menu's pictures: python3 heroes.py heroes.png"""
import sys
from pathlib import Path

from PIL import Image

OUT = Path(__file__).resolve().parents[3] / 'src/ui/heroes'
OUT.mkdir(exist_ok=True)
sheet = Image.open(sys.argv[1]).convert('RGB')
for i, who in enumerate(('warden', 'wayfinder', 'spellblade', 'tansy')):
    h = sheet.height
    sheet.crop((i * h, 0, i * h + h, h)).resize((160, 160), Image.LANCZOS).save(OUT / f'{who}.webp', quality=86)
