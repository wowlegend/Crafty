"""What title.tsx drew, made into what the title loads: the picture, the map living.ts moves it by, the bare sky, and the dots
that stand in until it is here.  python3 title.py wide.png tall.png"""
import base64, io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

UI = Path(__file__).resolve().parents[3] / 'src/ui/title'
SIZE = {'wide': ((2048, 1152), (1024, 576)), 'tall': ((960, 2016), (480, 1008))}
SKY_M = 2500  # nothing stands farther off than this but the mountain, which leaves no depth


def far(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    return 65535 / np.maximum(a[..., 0] * 256 + a[..., 1], 1)


def grey(m, size=None, blur=0.0, grow=0):
    im = Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8))
    if size:
        im = im.resize(size, Image.BOX)
    for _ in range(abs(grow)):
        im = im.filter(ImageFilter.MaxFilter(3) if grow > 0 else ImageFilter.MinFilter(3))
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(im).astype(np.float32) / 255


def make(shape, path):
    full, small = SIZE[shape]
    beside = lambda name: path.with_name(f'{path.stem}-{name}.png')
    picture, bare = Image.open(path).convert('RGB'), Image.open(beside('sky')).convert('RGB')
    z, alone, dry = far(beside('far')), far(beside('alone')), Image.open(beside('dry')).convert('RGB')
    how = json.loads(path.with_name(f'{path.stem}-how.json').read_text())
    lens = how['lens']
    # The mountain writes no depth: it is where the picture is not the bare sky.
    apart = np.abs(np.asarray(picture).astype(np.float32) - np.asarray(bare).astype(np.float32)).max(-1) / 255
    open_sky = z > SKY_M
    rock = grey(open_sky & (apart > 0.05), small)
    rock = grey(grey(np.where(rock > 0.6, 1.0, 0.0), grow=-2), grow=3)  # what shows between the leaves of a crown is none
    mountain = grey(grey(rock, grow=3), grow=-4) * grey(open_sky, small)
    falls = np.abs(np.asarray(picture).astype(np.float32) - np.asarray(dry).astype(np.float32)).max(-1) / 255
    falls = grey(open_sky * np.clip((falls - 0.03) * 5, 0, 1), small, blur=1.6)
    mountain = np.maximum(mountain, np.where(falls > 0.2, 1.0, 0.0))
    sky = grey(open_sky, small) * (1 - np.clip(mountain * 1.6, 0, 1))
    cast = np.where(grey(np.abs(alone - z) > 0.12 * z, small) > 0.45, 1.0, 0.0)
    cast = grey(grey(cast, grow=-2), grow=3)  # the blades that moved between the two drawings go, the people stay
    r, g, b = np.moveaxis(np.asarray(picture).astype(np.float32), -1, 0)
    plants = grey((g > r * 0.97) & (g > b * 1.12) & (z < 150), small, blur=2.2, grow=2)
    at = np.minimum(z, 1500)
    near = float(np.percentile(at, 0.05))
    dist = np.asarray(Image.fromarray(np.sqrt(near / at)).resize(small, Image.BOX))
    # How far a full gust pushes it across the picture (living.ts went): a blade by a few centimetres, a crown by a hand or two.
    metres = near / np.maximum(grey(dist, grow=3) ** 2, 1e-4)  # a crown is as near as its leaves, not as the sky between them
    reach = np.where(metres < 14, 0.030, np.where(metres < 26, 0.05, 0.16))
    sway = np.sqrt(np.clip(plants * 1.7, 0, 1) * reach * lens / metres / 0.023)
    still = np.maximum(cast, np.clip(mountain * 2, 0, 1))
    sway *= 1 - grey(still, blur=3, grow=4)
    yy, xx = np.mgrid[0:small[1], 0:small[0]]
    rim = np.clip(np.minimum(np.minimum(xx, small[0] - 1 - xx), np.minimum(yy, small[1] - 1 - yy)) / (0.03 * small[0]), 0, 1)
    sway = grey(sway * rim, blur=1.6)
    # Of the mountain the last map says where water falls: full there, low on the rock.
    # The Warden's cape stirs at its hem, and what is seen beside it with it.
    ahead = np.dot(how['hem'][:3], how['on'])
    hem = [(0.5 + lens * np.dot(how['hem'][:3], how['right']) / ahead) * small[0], small[1] / 2 - lens * np.dot(how['hem'][:3], how['up']) / ahead * small[0]]
    span = 0.42 * lens / ahead * small[0]
    sway = np.maximum(sway, 0.30 * (5.5 / ahead) ** 0.5 * np.exp(-((xx - hem[0]) ** 2 + ((yy - hem[1]) * 0.8) ** 2) / span ** 2))
    shade = np.where(mountain > 0.3, 0.3 * mountain + 0.7 * falls, (1 - sky) * (1 - cast))
    rows = [dist, sway, sky, shade]
    Image.fromarray(np.concatenate([(np.clip(r, 0, 1) * 255).astype(np.uint8) for r in rows])).convert('RGB').save(UI / f'meadow-{shape}-map.webp', quality=88, method=6)
    shown = picture.resize(full, Image.LANCZOS)
    shown.save(UI / f'meadow-{shape}.avif', quality=QUALITY[shape], speed=2)
    bare.resize(full, Image.LANCZOS).save(UI / f'meadow-{shape}-sky.avif', quality=46, speed=2)
    print(shape, 'near', round(near, 4), {p.name: p.stat().st_size for p in sorted(UI.glob(f'meadow-{shape}*'))})
    return shown, near, how


# Where firelight.css holds each on a screen of another shape (.meadow img).
FIT = {'wide': [0.78, 0.7], 'tall': [0.5, 0.34]}
HEAD = '''// What the meadow's two pictures were taken with (scripts/art/title/title.py writes this file), for living.ts to move them by: the lens, the
// way the eye looked, and the chests of the three heroes and the pup, each with how small it is. `fit` is where firelight.css holds each on a screen of another shape.
import type { Shot } from './living.ts';
import wide from './meadow-wide.avif';
import wideMap from './meadow-wide-map.webp';
import wideSky from './meadow-wide-sky.avif';
import tall from './meadow-tall.avif';
import tallMap from './meadow-tall-map.webp';
import tallSky from './meadow-tall-sky.avif';

'''
QUALITY = {'wide': 49, 'tall': 41}
if __name__ == '__main__':
    wide, tall = map(Path, sys.argv[1:3])
    (shown, near, how), (_, near_tall, how_tall) = make('wide', wide), make('tall', tall)
    line = lambda name, shape, near, how: (f"export const {name}: Shot = {{ picture: {shape}, map: {shape}Map, sky: {shape}Sky, shift: [0, 0], eye: [0, 0, 0], near: {near:.4f}, fit: {json.dumps(FIT[shape])}, "
                                           + ', '.join(f'{k}: {json.dumps(how[k])}' for k in ('lens', 'right', 'up', 'on', 'folk')) + ' };\n')
    (UI / 'meadowShots.ts').write_text(HEAD + line('WIDE', 'wide', near, how) + line('TALL', 'tall', near_tall, how_tall))
    dots = io.BytesIO()
    shown.resize((20, 11), Image.BOX).save(dots, 'WEBP', quality=60, method=6)
    (UI / 'meadowDots.ts').write_text("/** The meadow in 20 by 11 dots, stretched soft: its colours, before the picture is here. */\n"
                                      f"export const DOTS = 'data:image/webp;base64,{base64.b64encode(dots.getvalue()).decode()}';\n")
