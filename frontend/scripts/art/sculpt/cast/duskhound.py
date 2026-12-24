"""The Duskhound: the night's own wolf, the grey of the last light with the violet still in it, and eyes like coals."""
import _wolf
from _wolf import FINE, grain, look, make_wolf  # noqa: F401  (FINE, grain: for bake.py)

LOOK = look(back='#3F3558', side='#6B5E86', belly='#BDB2C8', face='#5C5074', sock='#2E2740', eye='#FFB52E', mane='#4A3E68', inner='#9A7684', count=2350, tint=1.34)
MATTER = _wolf.matter(LOOK)
STRANDS = {'hairs': 26, 'wide': (0.010, 0.024), 'spread': 0.90, 'blunt': 0.12}
COAT_ROUGH = 0.86


def make():
    return make_wolf('mob-duskhound', LOOK, scale=1.18)
