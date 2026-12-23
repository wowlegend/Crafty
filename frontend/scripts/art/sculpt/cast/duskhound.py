"""The Duskhound: the night's own wolf, violet as the last of the light, with eyes like coals."""
import _wolf
from _wolf import FINE, grain, look, make_wolf  # noqa: F401  (FINE, grain: for bake.py)

LOOK = look(back='#6440AE', side='#9268D6', belly='#DCC8F8', face='#8457C8', sock='#4C2F8E', eye='#FFB52E', mane='#7850C2', inner='#D48BB8')
MATTER = _wolf.matter(LOOK)


def make():
    return make_wolf('mob-duskhound', LOOK, scale=1.18)
