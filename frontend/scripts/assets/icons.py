#!/usr/bin/env python3
"""The game's icon at every size it is shown, cut from the three pictures in icon/: `cover` (the Warden under the title), `round`
(the same with all that matters inside the circle of 0.4 an Android launcher may cut it to) and `face` (a browser's tab, where no
word can be read). They were drawn in Blender from the game's own hero, his sword and the title screen's letters.

  pip install pillow && python3 scripts/assets/icons.py

A new picture gets new file names: a browser that has installed the game looks at the names in the manifest, not at the bytes.
"""
from pathlib import Path
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / 'public'
# The iPhone's is a JPEG because it rides in the page itself (vite.config.js iconInPage): a third of the PNG's weight.
SIZES = [
    ('cover', 180, 'apple-touch-icon.jpg', dict(quality=90, subsampling=0, optimize=True, progressive=False)),
    ('cover', 192, 'warden-192.webp', dict(quality=90, method=6)),
    ('cover', 512, 'warden-512.webp', dict(quality=88, method=6)),
    ('round', 512, 'warden-round-512.webp', dict(quality=88, method=6)),
    ('face', 96, 'face-96.png', dict(optimize=True)),
    ('face', 32, 'face-32.png', dict(optimize=True)),
    ('face', 16, 'face-16.png', dict(optimize=True)),
]
for name, size, file, how in SIZES:
    picture = Image.open(HERE / 'icon' / f'{name}.webp').convert('RGB').resize((size, size), Image.LANCZOS)
    if size <= 192:
        picture = picture.filter(ImageFilter.UnsharpMask(radius=0.6, percent=60, threshold=0))
    picture.save(PUBLIC / file, **how)
    print(f'{file}: {(PUBLIC / file).stat().st_size} bytes')
