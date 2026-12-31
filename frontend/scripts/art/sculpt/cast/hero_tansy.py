"""Tansy as a hero one can be: the family's girl (kid.py) with her hands free, standing as tall as the others do, so that what moves them moves her; the game draws her
at her own size (src/game/heroes.ts)."""
import kid
from build import Character
from kid import *  # noqa: F401,F403
from kid import MATTER as HERS
from human import PEOPLE, Human

DYED = ('cape', 'tie')
PARTS = {'skin': ('head',), 'hair': ('hair', 'scalp', 'fringe', 'plait', 'loose'), 'second': ('shirt', 'tunic', 'cuffs'), 'legs': ('breeches',), 'leather': ('boots',)}


def make():
    f = kid.make(play=True)
    macro, tall = PEOPLE['hero']
    k = Human(macro, tall=tall).at['hips'][1] / f.A['hips'][1]
    print(f'  hips {f.A["hips"][1]:.3f}, drawn {k:.3f} times as large')
    cloak = {**f.cloak, 'hems': [[round(v * k, 4) for v in hem] for hem in f.cloak['hems']], 'stout': 1.4}  # a full shirt on a small body, all of it drawn larger
    return Character('hero-tansy', f.r, f.sh, [], scale=k, lift=0.0, extras={'fists': f.r.fists, 'cloak': cloak})


MATTER = {**HERS, '#E4E4E6': 'cloth'}
