"""What every four-legged beast does alike: gives the way it was struck, is driven two steps, dies on its side. The dog of the
recordings was never hit, so these are its real standing body bent and thrown by keys; its paws hold the ground until they step."""
from cut import Cut

STAND = 'Dog_Idle'
AT = 540    # a frame of it where the dog stands square


def alert(ms, ears=1.0):
    """What never stops while it stands: an ear turned to a sound, a blink."""
    def bumps(turn, *when, wide=70):
        keys = [(0, (0, 0, 0))]
        for at, k in when:
            keys += [(at * ms - wide, (0, 0, 0)), (at * ms, tuple(k * v for v in turn)), (at * ms + wide, (0, 0, 0))]
        return keys + [(ms, (0, 0, 0))]
    blink = [(t, (0.1 + k[0], 0, 0)) for t, k in bumps((0.9, 0, 0), (0.22, 1), (0.54, 1), (0.58, 1), (0.83, 1))]
    return {'ear_L': bumps((-12, 22, -20), (0.17, ears), (0.41, 0.7 * ears), (0.45, 0.5 * ears)), 'ear_R': bumps((-12, -22, 20), (0.31, 0.6 * ears), (0.72, ears)), 'shut': blink}


def flat(ms, by=-34):
    """Ears laid back all through: a gallop, a snarl."""
    return {j: [(0, (by, 0, 0)), (ms, (by, 0, 0))] for j in ('ear_L', 'ear_R')}


def keyed(name, *keys, src=STAND, frames=None, base=None, size=1.0, **more):
    """A move of leans alone: (ms, {joint: turn}) keys, over the standing dog or `frames` of another take. size scales every length."""
    end = keys[-1][0]
    lean = []
    for ms, d in keys:
        d = {**(base or {}), **d}
        lean.append((ms, {k: tuple(v * size for v in t) if k == 'place' or k.startswith('paw') else t for k, t in d.items()}))
    return Cut(name, src, frames or [(0, AT), (end, AT + end * 0.03)], lean=lean, **more)


def joy(size=1.0, base=None, wag=34):
    """Patted: down on its elbows with its tail going, up, and a hop."""
    t = lambda k: {'tail0': (-14, wag * k, 0), 'hips': (6, 3 * k, 0)}
    return keyed('joy', (0, {}),
                 (180, {'place': (0, -.12, -.05), 'chest': (14, 0, 0), 'neck': (-20, 0, 8), 'head': (-6, 0, 14), 'jaw': (12, 0, 0), **t(1)}),
                 (330, {'place': (0, -.13, -.05), 'chest': (15, 0, 0), 'neck': (-20, 0, 4), 'head': (-8, 0, 8), 'jaw': (16, 0, 0), **t(-1)}),
                 (480, {'place': (0, -.12, -.05), 'chest': (14, 0, 0), 'neck': (-20, 0, -8), 'head': (-6, 0, -14), 'jaw': (16, 0, 0), **t(1)}),
                 (620, {'place': (0, -.04, 0), 'chest': (0, 0, 0), 'neck': (-10, 0, 0), 'jaw': (14, 0, 0), **t(-1)}),
                 (740, {'place': (0, .16, 0), 'chest': (-8, 0, 0), 'jaw': (10, 0, 0), 'pawF_L': (0, .18, .04), 'pawF_R': (0, .16, .02), 'pawB_L': (0, .06, 0), 'pawB_R': (0, .06, 0), **t(1)}),
                 (880, {'place': (0, -.05, 0), **t(-1)}), (1100, {}), size=size, base=base)


def reactions(size=1.0, base=None, slow=1.0):
    def k(name, *keys, **more):
        return keyed(name, *((round(ms * slow), d) for ms, d in keys), size=size, base=base, **more)
    jaw, rest = {'jaw': (26, 0, 0), 'ear_L': (-34, 0, 0), 'ear_R': (-34, 0, 0), 'shut': (.9, 0, 0)}, {'shut': (.1, 0, 0)}
    back = (round(520 * slow), 'idle')
    return [
        k('flinchF', (0, rest), (80, {'place': (0, -.02, -.10), 'chest': (-7, 0, 0), 'neck': (-14, 0, 0), 'head': (22, 0, 8), **jaw}), (180, {'place': (0, -.03, -.06), 'neck': (6, 0, 0), 'head': (-6, 0, -4)}), (360, rest)),
        k('flinchB', (0, rest), (80, {'place': (0, -.05, .08), 'hips': (-9, 0, 0), 'neck': (-10, 0, 0), 'head': (-14, 0, 0), **jaw}), (180, {'place': (0, -.03, .03), 'hips': (-3, 0, 0)}), (360, rest)),
        k('flinchL', (0, rest), (80, {'place': (-.09, -.03, 0), 'spine': (0, 10, 6), 'neck': (0, 16, 10), 'head': (0, 14, 14), **jaw}), (180, {'place': (-.04, -.03, 0), 'neck': (0, -6, 0)}), (360, rest)),
        k('flinchR', (0, rest), (80, {'place': (.09, -.03, 0), 'spine': (0, -10, -6), 'neck': (0, -16, -10), 'head': (0, -14, -14), **jaw}), (180, {'place': (.04, -.03, 0), 'neck': (0, 6, 0)}), (360, rest)),
        # Driven back: the head is thrown up, the haunches fold, the forepaws scrabble back under it one after the other.
        k('staggerF', (0, rest),
          (110, {'place': (0, -.06, -.20), 'hips': (-8, 0, 0), 'chest': (-8, 0, 0), 'neck': (-26, 6, 0), 'head': (-14, 0, 16), **jaw}),
          (230, {'place': (0, -.15, -.38), 'hips': (-12, 0, 0), 'neck': (4, 12, 0), 'head': (10, 8, -10), 'pawF_L': (0, .10, -.24), 'pawB_L': (0, 0, -.16)}),
          (360, {'place': (0, -.16, -.46), 'hips': (-8, 0, 0), 'neck': (16, 8, 0), 'head': (16, 0, -14), 'pawF_L': (0, 0, -.42), 'pawF_R': (0, .10, -.22), 'pawB_L': (0, 0, -.38), 'pawB_R': (0, .06, -.20)}),
          (540, {'place': (0, -.12, -.46), 'neck': (20, -8, 0), 'head': (10, 0, 10), 'pawF_L': (0, 0, -.44), 'pawF_R': (0, 0, -.44), 'pawB_L': (0, 0, -.44), 'pawB_R': (0, 0, -.44)}),
          (800, {'place': (0, -.05, -.45), 'neck': (10, 0, 0), 'pawF_L': (0, 0, -.45), 'pawF_R': (0, 0, -.45), 'pawB_L': (0, 0, -.45), 'pawB_R': (0, 0, -.45)}), then=None),
        *(k('stagger' + side, (0, rest),
            (110, {'place': (-.16 * s, -.05, 0), 'hips': (0, -4 * s, -8 * s), 'spine': (0, 12 * s, 0), 'neck': (-6, 20 * s, 14 * s), 'head': (0, 10 * s, 20 * s), **jaw}),
            (240, {'place': (-.34 * s, -.13, 0), 'hips': (0, 0, 9 * s), 'neck': (8, -10 * s, 0), 'head': (6, 0, -12 * s), f'pawF_{far}': (-.42 * s, .08, .05), f'pawB_{far}': (-.38 * s, .05, 0)}),
            (390, {'place': (-.42 * s, -.14, 0), 'hips': (0, 0, 5 * s), 'neck': (16, 0, 0), f'pawF_{far}': (-.50 * s, 0, .05), f'pawB_{far}': (-.46 * s, 0, 0), f'pawF_{near}': (-.22 * s, .08, 0), f'pawB_{near}': (-.20 * s, .05, 0)}),
            (560, {'place': (-.42 * s, -.10, 0), 'neck': (18, -6 * s, 0), 'head': (8, 0, 8), f'pawF_{far}': (-.44 * s, 0, 0), f'pawB_{far}': (-.42 * s, 0, 0), f'pawF_{near}': (-.42 * s, 0, 0), f'pawB_{near}': (-.42 * s, 0, 0)}),
            (800, {'place': (-.42 * s, -.03, 0), 'neck': (6, 0, 0), **{p: (-.42 * s, 0, 0) for p in ('pawF_L', 'pawF_R', 'pawB_L', 'pawB_R')}})) for side, s, near, far in (('L', 1, 'L', 'R'), ('R', -1, 'R', 'L'))),
        k('staggerB', (0, rest),
          (110, {'place': (0, -.12, .14), 'hips': (10, 0, 0), 'neck': (-18, 0, 0), 'head': (-18, 0, 0), **jaw}),
          (240, {'place': (0, -.22, .30), 'hips': (12, 0, 0), 'chest': (8, 0, 0), 'neck': (14, 0, 0), 'pawF_L': (0, .08, .34), 'pawB_R': (0, .05, .18)}),
          (400, {'place': (0, -.18, .40), 'hips': (6, 0, 0), 'neck': (18, 0, 0), 'pawF_L': (0, 0, .44), 'pawF_R': (0, .08, .22), 'pawB_R': (0, 0, .36), 'pawB_L': (0, .05, .2)}),
          (800, {'place': (0, -.04, .42), 'neck': (6, 0, 0), **{p: (0, 0, .42) for p in ('pawF_L', 'pawF_R', 'pawB_L', 'pawB_R')}})),
        # The forelegs go first and the shoulder ploughs in, then the haunches roll over it and it lies.
        k('die', (0, rest),
          (110, {'place': (0, -.08, -.10), 'chest': (-8, 0, 0), 'neck': (-24, 0, 0), 'head': (-16, 0, 14), 'jaw': (30, 0, 0)}),
          (300, {'place': (.05, -.30, -.05), 'hips': (14, 0, -14), 'chest': (10, 0, -10), 'neck': (22, 0, -10), 'head': (10, 0, -10), 'slack': (.35, 0, 0), 'jaw': (20, 0, 0)}),
          (480, {'place': (.16, -.50, 0), 'hips': (8, 6, -52), 'chest': (0, 0, -4), 'neck': (16, 0, -10), 'head': (4, 0, -12), 'slack': (.85, 0, 0), 'jaw': (12, 0, 0)}),
          (640, {'place': (.22, -.60, 0), 'hips': (2, 8, -84), 'neck': (4, 0, -4), 'head': (-4, 0, -4), 'slack': (1, 0, 0), 'jaw': (14, 0, 0)}),
          (760, {'place': (.22, -.57, 0), 'hips': (2, 8, -78), 'neck': (-2, 0, 0), 'head': (-2, 0, 4), 'slack': (1, 0, 0), 'jaw': (18, 0, 0)}),
          (1100, {'place': (.22, -.61, 0), 'hips': (2, 8, -86), 'slack': (1, 0, 0), 'jaw': (12, 0, 0), 'shut': (1, 0, 0)})),
    ]
