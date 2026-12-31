"""The storm hound at each of its ages, and its mother: one dog, four sizes."""
from _beast import alert, calm, flat, joy, keyed, reactions
from cut import Cut


# One that carries a rider runs level: at a free gallop its neck comes up into the rider's face once a stride.
LEVEL = {'hips': 0.3, 'spine': 0.3, 'chest': 0.3, 'neck': 0.35, 'head': 0.4, 'rise': 0.4}


def cuts(size, quick=1.0, ridden=False):
    """size: its shoulder's height beside a full-grown hound's. A small one's legs go quicker for the same ground."""
    t = lambda ms: round(ms * quick)
    return [
        Cut('idle', 'Dog_Idle', [(0, 540), (5200, 788)], loop=True, fps=20, also=alert(5200, 1.3),
            lean=[(0, {}), (900, {'neck': (3, 9, 0), 'head': (2, 12, 4)}), (1700, {'neck': (4, 10, 0), 'head': (0, 14, 14)}), (2500, {'neck': (10, 0, 0), 'head': (4, -2, 0)}), (3300, {'neck': (8, -8, 0), 'head': (0, -12, -10)}), (4300, {'neck': (0, -4, 0), 'head': (-4, -4, 0)}), (5200, {})]),
        Cut('walk', 'Dog_Walk', [(0, 268), (t(1050), 315)], loop=True, fps=30),
        Cut('trot', 'Dog_Trot', [(0, 206), (t(640), 238)], loop=True, fps=30),
        Cut('run', 'Dog_Gallop', [(0, 267), (t(580), 292)], loop=True, fps=30, also=flat(t(580)), give=LEVEL if ridden else None),
        keyed('bite',
              (0, {}), (t(200), {'place': (0, -.12, -.16), 'chest': (8, 0, 0), 'neck': (16, 0, 0), 'head': (-18, 0, 0), 'jaw': (18, 0, 0)}),
              (t(400), {'place': (0, -.05, .26), 'chest': (-6, 0, 4), 'neck': (24, 0, 6), 'head': (-20, 0, 10), 'jaw': (36, 0, 0), 'pawF_L': (0, .10, .24)}),
              (t(450), {'place': (0, -.08, .36), 'chest': (2, 0, 4), 'neck': (30, 0, 6), 'head': (4, 0, 12), 'jaw': (-2, 0, 0), 'pawF_L': (0, 0, .42), 'pawF_R': (0, .05, .1)}),
              (t(560), {'place': (0, -.12, .34), 'neck': (26, 16, 0), 'head': (8, 14, -10), 'pawF_L': (0, 0, .42), 'pawF_R': (0, 0, .2)}),
              (t(660), {'place': (0, -.10, .24), 'neck': (14, -14, 0), 'head': (4, -10, 8), 'jaw': (4, 0, 0), 'pawF_L': (0, 0, .42), 'pawF_R': (0, 0, .2)}),
              (t(900), {}), size=size, live=[[t(380), t(470)]], also=flat(t(900)), next=t(560), out=t(640), hand='J'),
        # Down on its haunches, and its nose goes up to the sky.
        Cut('howl', 'Dog_Rear', [(0, 10), (320, 22), (1000, 23.5), (1500, 22), (1900, 12)], then=(1500, 'idle'),
            lean=[(0, {}), (320, {'neck': (-14, 0, 0), 'head': (-18, 0, 0), 'jaw': (10, 0, 0)}), (520, {'neck': (-22, 0, 0), 'head': (-24, 0, 0), 'jaw': (22, 0, 0)}), (1300, {'neck': (-20, 4, 0), 'head': (-26, 3, 4), 'jaw': (18, 0, 0)}), (1550, {'neck': (-6, 0, 0), 'head': (-6, 0, 0), 'jaw': (4, 0, 0)}), (1900, {})]),
        joy(size),
        *calm(size, slow=quick, grass=False),
        *reactions(size),
    ]
