"""The storm hound, mother."""
import _wolf
from _storm import LOOKS, storm
from _wolf import FINE, grain  # noqa: F401  (for bake.py)

MATTER = _wolf.matter(LOOKS['mother'])


def make():
    return storm('mother')
