"""The hero's right hand: the one that holds the wand and strikes with nothing in it. HERO names whose."""
import os

from _hand import APART, FINE, dress, make_right  # noqa: F401

WHO = os.environ.get('HERO', 'warden')
MATTER = dress(WHO)


def make():
    return make_right(f'hand-{WHO}-right')
