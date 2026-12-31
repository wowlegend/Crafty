"""The stone giant a player turns into: the Silt Warden's own weight (siltwarden.py), in more of a hurry."""
from cut import Cut
from siltwarden import CUTS as WARDEN

BODY, PACK, BLADE = 'form-golem', 'form-golem', 0.4
UNPACKED = {'lope'}
TALL = 20
KEPT = ('idle', 'walk', 'swipeR', 'swipeL', 'slam', 'flinchF')
CUTS = [
    *(c for c in WARDEN if c.name in KEPT),
    # The brute's back and arms, on the legs of a sprint: with its own it would patter to keep up.
    Cut('lope', 'Mutant_Run', [(0, 0), (720, 26)], loop=True, fps=30, upright=TALL, gait=True),
    Cut('run', 'Sprint_Forward', [(0, 0), (720, 16)], loop=True, fps=30, gait=True, over='lope', square=True),
    # Up with both fists over its head, and down on them.
    Cut('leap', 'Mutant_Jump_Attack', [(0, 13), (180, 20), (520, 23.5)], up=0, upright=TALL),
    Cut('land', 'Mutant_Jump_Attack', [(0, 48), (260, 58), (700, 104)], then=(300, 'idle')),
    Cut('roar', 'Mutant_Roaring', [(0, 18), (320, 32), (620, 48), (1000, 74), (1500, 156)], upright=TALL),
]
