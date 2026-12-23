"""The hero's left hand: the open one, that carries blocks and casts. HERO names whose."""
import os

from _hand import APART, FINE, dress, make_right, mirror  # noqa: F401

WHO = os.environ.get('HERO', 'warden')
MATTER = dress(WHO)


def make():
    return mirror(make_right('hand'), f'hand-{WHO}-left')
