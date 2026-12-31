"""The Duskhound: a real dog's gait on a body made for the dark. It circles at a trot, comes in low at a gallop, and snaps."""
from _beast import alert, calm, flat, keyed, reactions
from cut import Cut

BODY, PACK, BLADE = 'mob-duskhound', 'mob-duskhound', 0.18
CUTS = [
    Cut('idle', 'Dog_Idle', [(0, 540), (5200, 788)], loop=True, fps=20, also=alert(5200),
        lean=[(0, {}), (900, {'neck': (3, 9, 0), 'head': (2, 12, 4)}), (1700, {'neck': (4, 10, 0), 'head': (0, 14, 3)}), (2500, {'neck': (12, 0, 0), 'head': (6, -2, 0)}), (3300, {'neck': (14, -8, 0), 'head': (4, -12, -3)}), (4300, {'neck': (0, -4, 0), 'head': (-4, -4, 0)}), (5200, {})]),
    Cut('walk', 'Dog_Walk', [(0, 268), (1050, 315)], loop=True, fps=30),
    Cut('trot', 'Dog_Trot', [(0, 206), (640, 238)], loop=True, fps=30),
    Cut('run', 'Dog_Gallop', [(0, 267), (580, 292)], loop=True, fps=30, also=flat(580)),
    # Weight back and jaws wide, then the whole body goes into the snap; the forepaws land with it.
    keyed('bite',
          (0, {}), (200, {'place': (0, -.12, -.16), 'chest': (8, 0, 0), 'neck': (16, 0, 0), 'head': (-18, 0, 0), 'jaw': (18, 0, 0)}),
          (320, {'place': (0, -.13, -.18), 'chest': (9, 0, 0), 'neck': (18, 0, 0), 'head': (-24, 0, 0), 'jaw': (34, 0, 0)}),
          (400, {'place': (0, -.05, .26), 'chest': (-6, 0, 4), 'neck': (24, 0, 6), 'head': (-20, 0, 10), 'jaw': (40, 0, 0), 'pawF_L': (0, .10, .24)}),
          (450, {'place': (0, -.08, .36), 'chest': (2, 0, 4), 'neck': (30, 0, 6), 'head': (4, 0, 12), 'jaw': (-2, 0, 0), 'pawF_L': (0, 0, .42), 'pawF_R': (0, .05, .1)}),
          (540, {'place': (0, -.12, .34), 'chest': (4, 0, 0), 'neck': (26, 16, 0), 'head': (8, 14, -10), 'jaw': (0, 0, 0), 'pawF_L': (0, 0, .42), 'pawF_R': (0, 0, .2)}),
          (640, {'place': (0, -.10, .24), 'neck': (14, -14, 0), 'head': (4, -10, 8), 'jaw': (4, 0, 0), 'pawF_L': (0, 0, .42), 'pawF_R': (0, 0, .2)}),
          (900, {}), live=[[380, 470]], also=flat(900), next=560, out=640, hand='J'),
    # Down on its elbows with its eyes on you, then off the ground in one bound.
    Cut('rush', 'Dog_Spring', [(0, 24), (420, 27), (500, 34), (620, 46), (760, 58), (900, 64)], live=[[440, 860]], also=flat(900), next=860, out=900, hand='J',
        lean=[(0, {}), (300, {'neck': (10, 0, 0), 'head': (-12, 0, 0), 'jaw': (12, 0, 0)}), (430, {'neck': (8, 0, 0), 'head': (-10, 0, 0), 'jaw': (18, 0, 0)}), (620, {'jaw': (38, 0, 0), 'place': (0, .16, 0)}), (760, {'jaw': (30, 0, 0)}), (900, {})]),
    # Up on its hind legs, over you, and down with both paws.
    Cut('maul', 'Dog_Rear', [(0, 10), (260, 40), (620, 78), (800, 90), (980, 104), (1500, 140)], live=[[820, 960]], also=flat(1500), next=1100, out=1200, hand='J', then=(1050, 'idle')),
    *calm(grass=False),
    *reactions(),
]
