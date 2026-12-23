"""The lost storm hound, a pup: knee high, all head and paws, a cloud with a streak of lightning down its back."""
import _wolf
from _storm import LOOKS, storm
from _wolf import FINE, grain  # noqa: F401  (for bake.py)

MATTER = _wolf.matter(LOOKS['pup'])


def make():
    return storm('pup')
