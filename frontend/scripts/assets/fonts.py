#!/usr/bin/env python3
"""The game's typefaces, cut to what the game says (all SIL OFL 1.1 but PuHuiTi, which is free for commercial use).

  Grenze 600            headings, buttons and numbers: a roman with a blackletter's cut, by Omnibus-Type
  Alegreya Sans 500/700 everything read: a warm calligraphic sans, by Huerta Tipografica
  ZCOOL XiaoWei         Chinese headings     PuHuiTi 3.0    Chinese text

The Chinese faces come in two files each: -core holds the characters src/ uses today, -rest the other common ones
(GB 2312 level 1). They stand behind each other in the font stack (theme/tokens.ts), so a browser fetches -core at the
first Chinese character and -rest only for one -core lacks: a new line of Chinese needs no new file. Run this again now
and then to move new characters into -core.

    npm pack @fontsource/grenze@5.3.1 @fontsource/alegreya-sans@5.3.1 @fontsource/zcool-xiaowei@5.3.1   (unpack each)
    python3 scripts/assets/fonts.py <dir holding the unpacked packages> <puhuiti>    needs fonttools, brotli

<puhuiti> is AlibabaPuHuiTi-3-55-Regular, or public/fonts/puhuiti-regular.woff2 from this repo's history before 2026-12-23.
"""
import glob, os, re, sys
from fontTools import subset, merge
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

PKG, PUHUITI = sys.argv[1], sys.argv[2]
OUT = 'public/fonts'
LATIN = set(range(0x20, 0x7F)) | set(range(0xA0, 0x100)) | {0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2212, 0xD7, 0x2192}
FEATURES = ['kern', 'liga', 'lnum', 'tnum', 'pnum', 'mark', 'mkmk', 'ccmp', 'locl']


def cut(font, chars, out, features=FEATURES):
    o = subset.Options()
    o.flavor, o.layout_features, o.hinting, o.desubroutinize, o.notdef_outline = 'woff2', features, False, True, True
    s = subset.Subsetter(o)
    s.populate(unicodes=chars)
    s.subset(font)
    subset.save_font(font, out, o)
    print(f'{out}: {os.path.getsize(out) // 1024} KB, {len(font.getBestCmap())} characters')


def find(pkg, name):
    return glob.glob(f'{PKG}/**/{pkg}*/**/{name}', recursive=True)[0]


cut(TTFont(find('fontsource-grenze', 'grenze-latin-600-normal.woff2')), LATIN, f'{OUT}/grenze-600.woff2')
for w in (500, 700):
    cut(TTFont(find('fontsource-alegreya-sans', f'alegreya-sans-latin-{w}-normal.woff2')), LATIN, f'{OUT}/alegreya-sans-{w}.woff2')

used = set()
for root, _, files in os.walk('src'):
    for f in files:
        if re.search(r'\.[jt]sx?$', f) and '.test.' not in f:
            used |= {ord(c) for c in re.sub(r'(^|\s)//.*$', '', open(os.path.join(root, f), encoding='utf8').read(), flags=re.M)}
cjk = lambda c: 0x3000 <= c <= 0x303F or 0x4E00 <= c <= 0x9FFF or 0xFF00 <= c <= 0xFFEF
punct = {ord(c) for c in '，。！？：；（）《》「」、…—·“”‘’％＋－'}
core = {c for c in used if cjk(c)} | punct
common = {ord(bytes([hi, lo]).decode('gb2312')) for hi in range(0xB0, 0xD8) for lo in range(0xA1, 0xFF)
          if not (hi == 0xD7 and lo > 0xF9)}
rest = common - core

pu = TTFont(PUHUITI)
have = set(pu.getBestCmap())
cut(TTFont(PUHUITI), core & have, f'{OUT}/puhuiti-core.woff2', ['kern'])
cut(TTFont(PUHUITI), rest & have, f'{OUT}/puhuiti-rest.woff2', ['kern'])

# As published, XiaoWei draws 回 as a solid block: its hole runs the way its frame does, and its inner box has none. (The
# rare 圃 蛔 徊 are broken the same way and are left out, for the next face to draw.)
BROKEN = {0x5703, 0x86D4, 0x5F8A}
def mend(font):
    name = font.getBestCmap().get(0x56DE)
    if not name:
        return
    pen = TTGlyphPen(None)
    for contour in contours(font['glyf'][name], font['glyf']):
        pts = [q for _, args in contour for q in args if q]
        hole = min(x for x, _ in pts) == 248 and max(x for x, _ in pts) == 770
        for op, args in (reversed_contour(contour) if hole else contour):
            getattr(pen, op)(*args)
    for op, pt in (('moveTo', (434, 296)), ('lineTo', (586, 296)), ('lineTo', (586, 512)), ('lineTo', (434, 512))):
        getattr(pen, op)(pt)
    pen.closePath()
    font['glyf'][name] = pen.glyph()


def contours(glyph, glyf):
    pen = RecordingPen(); glyph.draw(pen, glyf)
    out = []
    for op, args in pen.value:
        if op == 'moveTo':
            out.append([])
        out[-1].append((op, args))
    return out


def reversed_contour(contour):
    rec = RecordingPen(); pen = ReverseContourPen(rec)
    for op, args in contour:
        getattr(pen, op)(*args)
    return rec.value


# ZCOOL XiaoWei ships in slices; each slice gives what it holds of the set, and the pieces are joined again.
def joined(chars, out):
    parts = []
    for i, f in enumerate(sorted(glob.glob(f'{PKG}/**/zcool-xiaowei-*-400-normal.woff2', recursive=True))):
        font = TTFont(f)
        mine = (set(font.getBestCmap()) & chars) - {c for p in parts for c in p[1]}
        if not mine:
            continue
        o = subset.Options(); o.layout_features = []; o.hinting = False
        s = subset.Subsetter(o); s.populate(unicodes=mine); s.subset(font)
        font.flavor = None
        path = f'/tmp/_xw{i}.ttf'
        font.save(path)
        parts.append((path, mine))
    font = merge.Merger().merge([p for p, _ in parts])
    mend(font)
    cut(font, chars - BROKEN, out, [])
    for p, _ in parts:
        os.remove(p)

joined(core, f'{OUT}/xiaowei-core.woff2')
joined(rest, f'{OUT}/xiaowei-rest.woff2')
