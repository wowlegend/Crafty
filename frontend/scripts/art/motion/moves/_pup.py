"""The storm hound at each of its ages, and its mother: one dog, four sizes."""
from _beast import joy, keyed, reactions
from cut import Cut


def cuts(size, quick=1.0):
    """size: its shoulder's height beside a full-grown hound's. A small one's legs go quicker for the same ground."""
    t = lambda ms: round(ms * quick)
    return [
        Cut('idle', 'Dog_Idle', [(0, 540), (5200, 788)], loop=True, fps=20,
            lean=[(0, {}), (900, {'neck': (3, 9, 0), 'head': (2, 12, 4)}), (1700, {'neck': (4, 10, 0), 'head': (0, 14, 14)}), (2500, {'neck': (10, 0, 0), 'head': (4, -2, 0)}), (3300, {'neck': (8, -8, 0), 'head': (0, -12, -10)}), (4300, {'neck': (0, -4, 0), 'head': (-4, -4, 0)}), (5200, {})]),
        Cut('walk', 'Dog_Walk', [(0, 249), (t(1050), 296)], loop=True, fps=30),
        Cut('run', 'Dog_Gallop', [(0, 253), (t(580), 278)], loop=True, fps=30),
        keyed('bite',
              (0, {}), (t(200), {'place': (0, -.12, -.16), 'chest': (8, 0, 0), 'neck': (16, 0, 0), 'head': (-18, 0, 0), 'jaw': (18, 0, 0)}),
              (t(400), {'place': (0, -.05, .26), 'chest': (-6, 0, 4), 'neck': (24, 0, 6), 'head': (-20, 0, 10), 'jaw': (36, 0, 0), 'pawF_L': (0, .10, .24)}),
              (t(450), {'place': (0, -.08, .36), 'chest': (2, 0, 4), 'neck': (30, 0, 6), 'head': (4, 0, 12), 'jaw': (-2, 0, 0), 'pawF_L': (0, 0, .42), 'pawF_R': (0, .05, .1)}),
              (t(560), {'place': (0, -.12, .34), 'neck': (26, 16, 0), 'head': (8, 14, -10), 'pawF_L': (0, 0, .42), 'pawF_R': (0, 0, .2)}),
              (t(660), {'place': (0, -.10, .24), 'neck': (14, -14, 0), 'head': (4, -10, 8), 'jaw': (4, 0, 0), 'pawF_L': (0, 0, .42), 'pawF_R': (0, 0, .2)}),
              (t(900), {}), size=size, live=[[t(380), t(470)]], next=t(560), out=t(640), hand='J'),
        # Down on its haunches, and its nose goes up to the sky.
        Cut('howl', 'Dog_Rear', [(0, 10), (320, 22), (1000, 23.5), (1500, 22), (1900, 12)], then=(1500, 'idle'),
            lean=[(0, {}), (320, {'neck': (-14, 0, 0), 'head': (-18, 0, 0), 'jaw': (10, 0, 0)}), (520, {'neck': (-22, 0, 0), 'head': (-24, 0, 0), 'jaw': (22, 0, 0)}), (1300, {'neck': (-20, 4, 0), 'head': (-26, 3, 4), 'jaw': (18, 0, 0)}), (1550, {'neck': (-6, 0, 0), 'head': (-6, 0, 0), 'jaw': (4, 0, 0)}), (1900, {})]),
        joy(size),
        *reactions(size),
    ]
