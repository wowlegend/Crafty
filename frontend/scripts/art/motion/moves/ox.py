"""The Ox: a tonne of patience. The dog's footfalls at a third of its hurry, the back a beam, the head swinging with each step."""
from _beast import alert, calm, flat, joy, keyed, reactions
from cut import Cut

BODY, PACK, BLADE = 'mob-ox', 'mob-ox', 0.3
STIFF = {'hips': 0.6, 'spine': 0.35, 'chest': 0.4, 'neck': 0.5, 'head': 0.6, 'tail': 0.5}
CUTS = [
    Cut('idle', 'Dog_Idle', [(0, 540), (6400, 788)], loop=True, fps=15, also=alert(6400), give=STIFF,
        lean=[(0, {}), (1600, {'neck': (18, 4, 0), 'head': (12, 4, 0), 'jaw': (6, 0, 0)}), (2100, {'neck': (20, 4, 0), 'head': (12, 2, 0), 'jaw': (1, 4, 0)}), (2600, {'neck': (18, 4, 0), 'head': (12, 4, 0), 'jaw': (6, -3, 0)}), (4200, {'neck': (-2, -8, 0), 'head': (0, -12, 0)}), (6400, {})]),
    Cut('walk', 'Dog_Walk', [(0, 268), (1500, 315)], loop=True, fps=24, give=STIFF, stance=1.05, lean=[(0, {'neck': (4, 0, 0)}), (375, {'neck': (9, 0, 0)}), (750, {'neck': (4, 0, 0)}), (1125, {'neck': (9, 0, 0)}), (1500, {'neck': (4, 0, 0)})]),
    Cut('trot', 'Dog_Trot', [(0, 206), (900, 238)], loop=True, fps=30, give=STIFF, stance=1.05),
    Cut('run', 'Dog_Gallop', [(0, 267), (720, 292)], loop=True, fps=30, also=flat(720), give=STIFF, stance=1.05, lean=[(0, {'head': (14, 0, 0)}), (720, {'head': (14, 0, 0)})]),
    keyed('gore',
          (0, {}), (420, {'place': (0, -.07, -.18), 'chest': (6, 0, 0), 'neck': (22, 0, 0), 'head': (24, 0, 0)}),
          (700, {'place': (0, -.08, -.22), 'chest': (7, 0, 0), 'neck': (26, 0, 0), 'head': (30, 0, 0)}),
          (840, {'place': (0, -.02, .2), 'neck': (14, 10, 0), 'head': (0, 8, 0), 'pawF_L': (0, .1, .26)}),
          (950, {'place': (0, .02, .32), 'chest': (-7, 0, 0), 'neck': (-14, 16, 0), 'head': (-24, 12, 14), 'pawF_L': (0, 0, .4)}),
          (1150, {'place': (0, 0, .26), 'chest': (-4, 0, 0), 'neck': (-8, 6, 0), 'head': (-10, 6, 6), 'pawF_L': (0, 0, .4)}),
          (1700, {}), live=[[800, 970]], also=flat(1700, -20), next=1150, out=1300, hand='J', give=STIFF),
    joy(0.9),
    *calm(0.9, slow=1.3, asleep=(46, -14), give=STIFF),
    *reactions(size=0.9, slow=1.35),
]
