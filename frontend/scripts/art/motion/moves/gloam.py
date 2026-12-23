"""The Gloam: a hound the size of a horse, made of what the light leaves behind. It lies in the court until it is woken, and light on it is a blow."""
from _beast import alert, flat, keyed, reactions
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'boss-gloam', 'boss-gloam', None, 0.3
B = 1.45        # its keys are longer than a hound's by this
CUTS = [
    Cut('idle', 'Dog_Idle', [(0, 540), (6400, 788)], loop=True, fps=20, also=alert(6400),
        lean=[(0, {'neck': (14, 0, 0)}), (1400, {'neck': (18, 12, 0), 'head': (-6, 10, 4), 'jaw': (6, 0, 0)}), (2600, {'neck': (22, 10, 0), 'head': (-10, 12, 3), 'jaw': (10, 0, 0)}), (4200, {'neck': (22, -12, 0), 'head': (-8, -10, -3), 'jaw': (8, 0, 0)}), (5400, {'neck': (16, -6, 0), 'head': (-4, -4, 0), 'jaw': (3, 0, 0)}), (6400, {'neck': (14, 0, 0)})]),
    # Head under the line of its back, as a wolf comes that has already decided.
    Cut('walk', 'Dog_Walk', [(0, 268), (1250, 315)], loop=True, fps=30, lean=[(0, {'neck': (24, 0, 0), 'head': (-14, 0, 0)}), (1250, {'neck': (24, 0, 0), 'head': (-14, 0, 0)})]),
    Cut('trot', 'Dog_Trot', [(0, 206), (740, 238)], loop=True, fps=30, lean=[(0, {'neck': (18, 0, 0), 'head': (-12, 0, 0)}), (740, {'neck': (18, 0, 0), 'head': (-12, 0, 0)})]),
    Cut('run', 'Dog_Gallop', [(0, 267), (640, 292)], loop=True, fps=30, also=flat(640)),
    keyed('bite',
          (0, {}), (200, {'place': (0, -.12, -.18), 'chest': (8, 0, 0), 'neck': (14, 0, 0), 'head': (-18, 0, 0), 'jaw': (18, 0, 0)}),
          (330, {'place': (0, -.14, -.22), 'chest': (9, 0, 0), 'neck': (16, 0, 0), 'head': (-24, 0, 0), 'jaw': (36, 0, 0)}),
          (420, {'place': (0, -.05, .30), 'chest': (-6, 0, 4), 'neck': (24, 0, 6), 'head': (-18, 0, 12), 'jaw': (42, 0, 0), 'pawF_L': (0, .12, .26)}),
          (480, {'place': (0, -.08, .42), 'chest': (2, 0, 4), 'neck': (32, 0, 6), 'head': (4, 0, 14), 'jaw': (-2, 0, 0), 'pawF_L': (0, 0, .46), 'pawF_R': (0, .05, .1)}),
          (600, {'place': (0, -.12, .40), 'chest': (4, 0, 0), 'neck': (28, 20, 0), 'head': (8, 16, -12), 'jaw': (0, 0, 0), 'pawF_L': (0, 0, .46), 'pawF_R': (0, 0, .22)}),
          (730, {'place': (0, -.10, .28), 'neck': (16, -18, 0), 'head': (4, -12, 10), 'jaw': (4, 0, 0), 'pawF_L': (0, 0, .46), 'pawF_R': (0, 0, .22)}),
          (1050, {}), live=[[400, 500]], also=flat(1050), next=640, out=740, hand='J', size=B),
    Cut('rush', 'Dog_Spring', [(0, 24), (420, 27), (500, 34), (640, 46), (800, 58), (980, 64)], live=[[440, 900]], also=flat(980), next=900, out=980, hand='J',
        lean=[(0, {}), (300, {'neck': (10, 0, 0), 'head': (-12, 0, 0), 'jaw': (12, 0, 0)}), (430, {'neck': (8, 0, 0), 'head': (-10, 0, 0), 'jaw': (18, 0, 0)}), (640, {'jaw': (40, 0, 0), 'place': (0, .2, 0)}), (800, {'jaw': (32, 0, 0)}), (980, {})]),
    # Up on its hind legs, over you, and down with both paws.
    Cut('maul', 'Dog_Rear', [(0, 10), (300, 40), (700, 78), (900, 90), (1080, 104), (1650, 140)], live=[[920, 1060]], also=flat(1650), next=1200, out=1300, hand='J', then=(1150, 'idle')),
    # It was only the dark on the floor of the court. Then the dark has a head, and gets up, and shows its teeth.
    Cut('wake', 'Dog_Lie', [(0, 100), (1000, 60), (1200, 47), (1420, 34), (1650, 23), (2400, 8)], also={**flat(2400), 'shut': [(0, (1, 0, 0)), (300, (.9, 0, 0)), (420, (0, 0, 0)), (2400, (0, 0, 0))]}, then=(1900, 'idle'),
        lean=[(0, {'neck': (44, 0, 0), 'head': (30, 0, 0)}), (300, {'neck': (44, 0, 0), 'head': (30, 0, 0)}), (950, {'neck': (-6, 0, 0), 'head': (-6, 0, 0), 'jaw': (6, 0, 0)}), (1500, {'neck': (4, 0, 0), 'head': (-10, 0, 6), 'jaw': (24, 0, 0)}), (2000, {'neck': (18, 0, 0), 'head': (-16, 0, -6), 'jaw': (34, 0, 0)}), (2400, {})]),
    # The light: it goes up and away from it as from a fire, and comes down with less on.
    Cut('crack', 'Dog_Rear', [(0, 16), (240, 42), (480, 58), (800, 84), (1100, 122), (1600, 140)], also=flat(1600), then=(1000, 'idle'),
        lean=[(0, {}), (160, {'neck': (-20, 14, 0), 'head': (-20, 10, 24), 'jaw': (34, 0, 0)}), (420, {'neck': (-10, -24, 0), 'head': (-6, -18, -26), 'jaw': (44, 0, 0)}), (760, {'neck': (0, 26, 0), 'head': (0, 20, 26), 'jaw': (36, 0, 0)}), (1100, {'neck': (20, -8, 0), 'head': (10, 0, -8), 'jaw': (18, 0, 0)}), (1600, {})]),
    *reactions(B, slow=1.2),
]
