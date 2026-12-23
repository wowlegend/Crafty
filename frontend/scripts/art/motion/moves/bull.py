"""The frost bull a player turns into: the ox (ox.py) with its blood up. It canters where the ox walks, rears, and breaks the ground with both forehooves."""
from _beast import alert, flat, keyed, reactions
from cut import Cut
from ox import STIFF

BODY, PACK, WEAPON, BLADE = 'form-bull', 'form-bull', None, 0.4
LOW = {'neck': (16, 0, 0), 'head': (18, 0, 0)}      # horns first
CUTS = [
    Cut('idle', 'Dog_Idle', [(0, 540), (4800, 788)], loop=True, fps=20, also=alert(4800), give=STIFF,
        lean=[(0, {}), (1100, {'neck': (12, 5, 0), 'head': (10, 5, 0)}), (1700, {'neck': (14, -3, 0), 'head': (14, -8, 6)}), (2300, {'neck': (10, -6, 0), 'head': (6, -6, -5)}), (3400, {'neck': (-3, 6, 0), 'head': (-2, 9, 0)}), (4800, {})]),
    Cut('walk', 'Dog_Walk', [(0, 268), (1150, 315)], loop=True, fps=30, give=STIFF, stance=1.05, lean=[(0, {'neck': (4, 0, 0)}), (290, {'neck': (9, 0, 0)}), (575, {'neck': (4, 0, 0)}), (860, {'neck': (9, 0, 0)}), (1150, {'neck': (4, 0, 0)})]),
    Cut('trot', 'Dog_Trot', [(0, 206), (720, 238)], loop=True, fps=30, give=STIFF, stance=1.05, lean=[(0, {'head': (8, 0, 0)}), (720, {'head': (8, 0, 0)})]),
    Cut('run', 'Dog_Gallop', [(0, 267), (600, 292)], loop=True, fps=30, also=flat(600), give={**STIFF, 'spine': 0.55, 'chest': 0.55}, stance=1.05, lean=[(0, LOW), (600, LOW)]),
    keyed('gore',
          (0, {}), (200, {'place': (0, -.09, -.22), 'chest': (8, 0, 0), 'neck': (26, 0, 0), 'head': (30, 0, 0)}),
          (320, {'place': (0, -.10, -.26), 'chest': (9, 0, 0), 'neck': (30, 0, 0), 'head': (34, 0, 0)}),
          (420, {'place': (0, -.02, .28), 'neck': (14, 10, 0), 'head': (0, 8, 0), 'pawF_L': (0, .14, .34)}),
          (500, {'place': (0, .05, .46), 'chest': (-10, 0, 0), 'neck': (-20, 18, 0), 'head': (-30, 14, 18), 'pawF_L': (0, 0, .5)}),
          (680, {'place': (0, 0, .36), 'chest': (-5, 0, 0), 'neck': (-10, 6, 0), 'head': (-12, 6, 6), 'pawF_L': (0, 0, .5)}),
          (1100, {}), live=[[400, 510]], also=flat(1100, -20), next=600, out=760, hand='J', give=STIFF),
    keyed('hook',
          (0, {}), (200, {'place': (.06, -.09, -.18), 'chest': (6, -8, 0), 'neck': (20, -16, 0), 'head': (24, -16, -12)}),
          (320, {'place': (.08, -.10, -.20), 'chest': (7, -10, 0), 'neck': (22, -20, 0), 'head': (26, -20, -16)}),
          (420, {'place': (-.06, -.02, .24), 'neck': (10, 12, 0), 'head': (0, 14, 6), 'pawF_R': (0, .14, .3)}),
          (500, {'place': (-.10, .03, .38), 'chest': (-7, 10, 0), 'neck': (-14, 30, 0), 'head': (-20, 24, 22), 'pawF_R': (0, 0, .44)}),
          (680, {'place': (-.06, 0, .3), 'chest': (-3, 4, 0), 'neck': (-8, 12, 0), 'head': (-10, 8, 8), 'pawF_R': (0, 0, .44)}),
          (1100, {}), live=[[400, 510]], also=flat(1100, -20), next=600, out=760, hand='J', give=STIFF),
    # Up on its hind legs, and both forehooves through the ice. A dog that rears sits back on its haunches; a bull stands up on them.
    keyed('stamp',
          (0, {}), (120, {'place': (0, -.12, -.10), 'hips': (6, 0, 0), 'neck': (20, 0, 0), 'head': (14, 0, 0)}),
          (290, {'place': (0, .04, -.10), 'hips': (-30, 0, 0), 'chest': (-8, 0, 0), 'neck': (10, 0, 0), 'head': (12, 0, 0), 'pawF_L': (0, .66, .10), 'pawF_R': (0, .52, .16)}),
          (400, {'place': (0, .07, -.04), 'hips': (-38, 0, 0), 'chest': (-10, 0, 0), 'neck': (16, 0, 0), 'head': (18, 0, 0), 'pawF_L': (0, .86, .14), 'pawF_R': (0, .80, .20)}),
          (500, {'place': (0, -.12, .16), 'hips': (6, 0, 0), 'chest': (8, 0, 0), 'neck': (30, 0, 0), 'head': (26, 0, 0), 'pawF_L': (0, 0, .24), 'pawF_R': (0, 0, .30), 'jaw': (20, 0, 0)}),
          (580, {'place': (0, -.17, .16), 'hips': (5, 0, 0), 'chest': (9, 0, 0), 'neck': (22, 0, 0), 'head': (12, 0, 0), 'pawF_L': (0, 0, .24), 'pawF_R': (0, 0, .30), 'jaw': (12, 0, 0)}),
          (760, {'place': (0, -.08, .10), 'chest': (4, 0, 0), 'neck': (8, 0, 0), 'head': (4, 0, 0), 'pawF_L': (0, 0, .24), 'pawF_R': (0, 0, .30)}),
          (1100, {}), live=[[500, 570]], also=flat(1100), hand='J', give=STIFF, then=(700, 'idle')),
    Cut('leap', 'Dog_Spring', [(0, 30), (160, 38), (420, 50)], up=0, also=flat(420), give=STIFF, lean=[(0, {}), (420, LOW)]),
    # Its head low, and then all of it up and out.
    keyed('roar',
          (0, {}), (180, {'place': (0, -.10, -.16), 'chest': (8, 0, 0), 'neck': (26, 0, 0), 'head': (22, 0, 0)}),
          (420, {'place': (0, .04, .14), 'chest': (-10, 0, 0), 'neck': (-34, 0, 0), 'head': (-30, 0, 8), 'jaw': (26, 0, 0), 'pawF_R': (0, .10, .10)}),
          (560, {'place': (0, .03, .14), 'chest': (-10, 0, 0), 'neck': (-36, 8, 0), 'head': (-32, 6, -8), 'jaw': (30, 0, 0), 'pawF_R': (0, 0, .16)}),
          (800, {'place': (0, .02, .12), 'chest': (-9, 0, 0), 'neck': (-32, -8, 0), 'head': (-28, -6, 8), 'jaw': (28, 0, 0), 'pawF_R': (0, 0, .16)}),
          (1300, {}), also=flat(1300), give=STIFF),
    *(c for c in reactions(size=1.1, slow=1.2) if c.name == 'flinchF'),
]
