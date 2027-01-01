"""Astralope: the great antelope of the Rune line, runes going round its antlers."""
from _rune import COAT_EVEN, DEPTH, MATTER, STRANDS, antelope  # noqa: F401

FINE = {'head': .38, 'ears': .30, 'lids': .20, 'nose': .3}     # a small fine head on a large animal


def make():
    return antelope()
