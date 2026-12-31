"""The Husk: a drowned farmhand that swings its arms like wet rope."""
from _monster import lies
from cut import Cut

BODY, PACK, BLADE = 'mob-husk', 'mob-husk', 0.28


def jaw(*keys):
    return [(t, {'jaw': (a, 0, 0)}) for t, a in keys]


HANG = jaw((0, 9), (1, 9))
# Bent over as they come, but not so far that nobody sees the hollow in the breast and the light in it (sculpt/cast/husk.py).
OPEN = [(t, {'jaw': (9, 0, 0), 'spine': (-15, 0, 0), 'chest': (-15, 0, 0), 'neck': (-4, 0, 0), 'head': (-6, 0, 0)}) for t in (0, 1)]
ODD = [(t, {'jaw': (12, 0, 0), 'head': (4, 0, 15), 'neck': (3, 0, 7), 'spine': (7, 0, 0)}) for t in (0, 1)]
CUTS = [
    Cut('idle', 'Zombie_Idle_2', [(0, 0), (4333, 130)], loop=True, fps=30, lean=HANG),
    Cut('walk', 'Walking_15', [(0, 0), (1533, 46)], loop=True, fps=30, lean=OPEN),
    Cut('run', 'Zombie_Run', [(0, 0), (800, 24)], loop=True, fps=30, lean=OPEN),
    # Two more ways to stand, shamble and come at you (motion/body.ts begin): a wave of them is no drill.
    Cut('idle2', 'Zombie_Idle_2', [(0, 0), (4333, 130)], loop=True, fps=15, mirror=True, lean=HANG),
    Cut('walk2', 'Walking_15', [(0, 0), (1533, 46)], loop=True, gait=True, fps=30, mirror=True, lean=OPEN),
    Cut('run2', 'Zombie_Run', [(0, 0), (800, 24)], loop=True, gait=True, fps=30, mirror=True, lean=OPEN),
    Cut('idle3', 'Mutant_Breathing_Idle', [(0, 0), (4033, 121)], loop=True, fps=15, lean=ODD),
    Cut('walk3', 'Mutant_Walking', [(0, 0), (1433, 43)], loop=True, gait=True, fps=30, lean=ODD),
    Cut('run3', 'Zombie_Running', [(0, 0), (800, 24)], loop=True, gait=True, fps=30, lean=HANG),
    Cut('swipeR', 'Zombie_Attack_2', [(0, 7), (260, 17), (440, 23.4), (560, 24.6), (660, 32.5), (820, 38), (1250, 62)], live=[[570, 670]], next=760, out=1000, ahead=(0.5, 420, 680), lean=jaw((0, 9), (440, 18), (560, 14), (660, 30), (900, 22), (1250, 9))),
    Cut('swipeL', 'Zombie_Punching_2', [(0, 14), (300, 25), (450, 31.6), (560, 32.8), (660, 38.5), (830, 45), (1250, 72)], mirror=True, hand='L', live=[[570, 670]], next=760, out=1000, ahead=(0.4, 420, 680), lean=jaw((0, 9), (440, 20), (560, 14), (660, 30), (900, 22), (1250, 9))),
    Cut('slam', 'Zombie_Attack', [(0, 3), (330, 17), (620, 27), (780, 36), (900, 38), (985, 46.5), (1200, 55), (1800, 88)], live=[[905, 990]], ahead=(0.4, 850, 990), lean=jaw((0, 9), (600, 26), (900, 20), (985, 34), (1300, 18), (1800, 9))),
    Cut('lunge', 'Vampiric_Bite', [(0, 5), (480, 18), (660, 22), (780, 23.2), (960, 41), (1250, 52), (1900, 86)], live=[[800, 980]], ahead=(1.9, 770, 990), lean=jaw((0, 9), (600, 24), (780, 32), (900, 34), (990, 4), (1250, 20), (1900, 9))),
    Cut('flinchF', 'Zombie_Reaction_Hit', [(0, 9), (80, 17), (350, 40)], lean=jaw((0, 9), (90, 26), (350, 9))),
    Cut('flinchB', 'Standing_React_Small_From_Back', [(0, 1), (80, 6), (350, 20)], lean=jaw((0, 9), (90, 26), (350, 9))),
    Cut('flinchL', 'Standing_React_Small_From_Left', [(0, 1), (80, 7), (350, 23)], lean=jaw((0, 9), (90, 26), (350, 9))),
    Cut('flinchR', 'Standing_React_Small_From_Right', [(0, 1), (80, 7), (350, 23)], lean=jaw((0, 9), (90, 26), (350, 9))),
    Cut('staggerF', 'Zombie_Reaction_Hit_2', [(0, 13), (150, 20), (450, 36), (800, 60)], lean=jaw((0, 9), (90, 26), (800, 9))),
    Cut('staggerB', 'Standing_React_Large_From_Back', [(0, 3), (150, 14), (800, 60)], then=(430, 'idle'), lean=jaw((0, 9), (90, 26), (800, 9))),
    Cut('staggerL', 'Standing_React_Large_From_Left', [(0, 3), (150, 13), (800, 46)], aside=True, then=(430, 'idle'), lean=jaw((0, 9), (90, 26), (800, 9))),
    Cut('staggerR', 'Standing_React_Large_From_Right_3', [(0, 3), (150, 13), (800, 48)], aside=True, then=(430, 'idle'), lean=jaw((0, 9), (90, 26), (800, 9))),
    Cut('kneel', 'Zombie_Dying', [(0, 40), (900, 48), (1800, 40)], loop=True, fps=30, lean=HANG),
    Cut('rise', 'Zombie_Stand_Up', [(0, 8), (500, 42), (900, 70), (1200, 94)], lean=jaw((0, 14), (300, 24), (1200, 12))),
    *lies(rest=9),
    Cut('die', 'Zombie_Death', [(0, 6), (300, 24), (700, 50), (900, 60), (1200, 85)], lean=jaw((0, 14), (300, 24), (1200, 12))),
]
