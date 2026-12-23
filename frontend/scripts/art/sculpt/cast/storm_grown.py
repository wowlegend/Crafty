"""The storm hound, grown."""
import _wolf
from _storm import LOOKS, storm
from _wolf import FINE, grain  # noqa: F401  (for bake.py)

MATTER = _wolf.matter(LOOKS['grown'])


def make():
    return storm('grown')
