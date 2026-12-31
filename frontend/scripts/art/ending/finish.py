"""The last step of bay.py: the look's bloom, local contrast and grade (its post.py, key X), then the file. Run by itself on what
KEEP=1 left, `python3 finish.py bay.png.npy out.png ev=.6`, it tries other numbers in seconds."""
import os, sys
import numpy as np
from PIL import Image


def golden(a):
    """What shines and is gold keeps its colour: past white the grade would bleach it to cream, and mended means gold."""
    r, ratio = a[..., 0], a[..., 2] / np.maximum(a[..., 0], 1e-4)
    m = np.clip((r - .95) / .6, 0, 1) * np.clip((.36 - ratio) / .12, 0, 1) * np.clip((a[..., 1] / np.maximum(r, 1e-4) - .36) / .1, 0, 1)
    to = np.stack([np.minimum(r, 1.65), np.minimum(r, 1.65) * .50, np.minimum(r, 1.65) * .07], -1)
    return a + (to - a) * (m * .85)[..., None]


LIMIT = 255_000  # bytes: the page waits for it


def save(a, path, **over):
    import post
    k = dict(ev=.14, power=1.74, clar=.29, rays=0, vig=.04)
    k.update(over)
    im = Image.fromarray(post.grade(golden(a.astype(np.float32)), 'X', **k))
    if not path.endswith('.webp'):
        return im.save(path)
    for q in range(90, 40, -2):
        im.save(path, quality=q, method=6)
        if os.path.getsize(path) <= LIMIT:
            return print(path, im.size, 'quality', q, os.path.getsize(path))
    raise SystemExit(f'{path} is over {LIMIT} bytes at every quality')


if __name__ == '__main__':
    sys.path.insert(0, os.environ['CRAFTY_LOOKS'])
    save(np.load(sys.argv[1]), sys.argv[2], **{k: float(v) for k, v in (q.split('=') for q in sys.argv[3:])})
