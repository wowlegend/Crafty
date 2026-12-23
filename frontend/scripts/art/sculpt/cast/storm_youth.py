"""The storm hound, youth."""
import _wolf
from _storm import LOOKS, storm
from _wolf import FINE, grain  # noqa: F401  (for bake.py)

MATTER = _wolf.matter(LOOKS['youth'])


def make():
    return storm('youth')
