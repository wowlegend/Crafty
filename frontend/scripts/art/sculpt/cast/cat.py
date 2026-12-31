"""The village cat: a ginger tabby with green eyes, white below. A cat of the high snow (`_lynx.py`) at a house cat's size, in a house cat's coat."""
from _lynx import COAT_EVEN, DEPTH, FINE, STRANDS, STAGES, TABBY, grain_of, lynx
from _lynx import MATTER as _WILD

grain = grain_of(STAGES[TABBY])
MATTER = {**_WILD, **{c: 'down' for c in STAGES[TABBY].paint}, **{c: 'wet' for c in ('#A8C84A', '#E4F0A0', '#5E8A2C')}}


def make():
    return lynx(TABBY)
