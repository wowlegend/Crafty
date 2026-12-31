"""The Boar: a barrel on short legs. The dog's gait with its back held stiff and its head low, and a gore that comes up from under."""
from _beast import alert, calm, flat, joy, keyed, reactions
from cut import Cut

BODY, PACK, BLADE = 'mob-boar', 'mob-boar', 0.22
STIFF = {'hips': 0.75, 'spine': 0.45, 'chest': 0.5, 'neck': 0.45, 'head': 0.5, 'tail': 0.4}
CUTS = [
    Cut('idle', 'Dog_Idle', [(0, 540), (4200, 788)], loop=True, fps=20, also=alert(4200), give=STIFF,
        lean=[(0, {}), (700, {'neck': (12, 0, 0), 'head': (12, 6, 0)}), (1200, {'neck': (14, 4, 0), 'head': (9, 8, 0)}), (1500, {'neck': (14, 4, 0), 'head': (14, 8, 0)}), (2500, {'neck': (4, -6, 0), 'head': (2, -10, 0)}), (4200, {})]),
    Cut('walk', 'Dog_Walk', [(0, 268), (760, 315)], loop=True, fps=30, give=STIFF, stance=1.1),
    Cut('trot', 'Dog_Trot', [(0, 206), (470, 238)], loop=True, fps=30, give=STIFF, stance=1.1),
    Cut('run', 'Dog_Gallop', [(0, 267), (440, 292)], loop=True, fps=30, also=flat(440), give=STIFF, stance=1.1),
    keyed('gore',
          (0, {}), (260, {'place': (0, -.07, -.12), 'chest': (9, 0, 0), 'neck': (16, 0, 0), 'head': (16, 0, 0)}),
          (430, {'place': (0, -.08, -.14), 'chest': (10, 0, 0), 'neck': (20, 0, 0), 'head': (22, 0, 0)}),
          (520, {'place': (0, -.03, .16), 'chest': (0, 0, 0), 'neck': (10, 8, 0), 'head': (-6, 8, 0), 'pawF_L': (0, .06, .16)}),
          (590, {'place': (0, .02, .24), 'chest': (-9, 0, 0), 'neck': (-16, 14, 0), 'head': (-26, 12, 12), 'pawF_L': (0, 0, .26), 'jaw': (14, 0, 0)}),
          (720, {'place': (0, 0, .2), 'chest': (-6, 0, 0), 'neck': (-10, 6, 0), 'head': (-14, 6, 6), 'pawF_L': (0, 0, .26)}),
          (1100, {}), live=[[490, 610]], also=flat(1100), next=760, out=900, hand='J', give=STIFF),
    joy(0.62),
    *calm(0.62, slow=0.9, neck=(40, 20), asleep=(44, -12), give=STIFF),
    *reactions(size=0.62),
]
