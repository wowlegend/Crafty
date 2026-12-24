"""One of ambientCG's photographs, square and 512 px a side, 0 to 1: what bake-ground.py, bake-surfaces.py and bake-place-surfaces.py read."""
import numpy as np
from PIL import Image

SIZE = 512


def read(path):
    im = Image.open(path).convert('RGB')
    if im.width != im.height:  # a half tile repeats to a square
        side = max(im.size)
        square = Image.new('RGB', (side, side))
        for y in range(0, side, im.height):
            for x in range(0, side, im.width):
                square.paste(im, (x, y))
        im = square
    return np.asarray(im.resize((SIZE, SIZE), Image.LANCZOS), dtype=np.float64) / 255
