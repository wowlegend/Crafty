"""The Bonepicker: a thief's gait, all knees and neck, and a pick that comes down like a woodpecker's beak."""
from _monster import always, gape, reactions, sleeps
from cut import Cut

BODY, PACK, BLADE = 'mob-bonepicker', 'mob-bonepicker', 0.55
STOOP = {'spine': (13, 0, 0), 'chest': (11, 0, 0), 'neck': (-9, 0, 0), 'head': (-13, 0, 0)}
# The recordings creep with the breast to the ground. It carries a fire there (sculpt/cast/bonepicker.py), and shows it.
UP = {'spine': (-24, 0, 0), 'chest': (-24, 0, 0), 'neck': (-4, 0, 0), 'head': (-8, 0, 0)}
WALKS = {'spine': (-34, 0, 0), 'chest': (-32, 0, 0), 'neck': (2, 0, 0), 'head': (0, 0, 0)}
JAW = 5
CUTS = [
    Cut('idle', 'Crouch_Torch_Idle_01', [(0, 0), (6800, 205)], loop=True, fps=30, lean=always(6800, UP | {'jaw': (JAW, 0, 0)})),
    Cut('walk', 'Sneak_Walk', [(0, 0), (900, 27)], loop=True, fps=30, lean=always(900, WALKS | {'jaw': (JAW, 0, 0)})),
    Cut('run', 'Standing_Torch_Run_Forward', [(0, 0), (640, 20)], loop=True, fps=30, lean=always(640, {**STOOP, 'jaw': (12, 0, 0)})),
    # Another way to stand and to go, for the one beside it (motion/body.ts begin).
    Cut('idle2', 'Crouch_Torch_Idle_01', [(0, 0), (6800, 205)], loop=True, fps=30, mirror=True, lean=always(6800, UP | {'jaw': (JAW + 6, 0, 0), 'head': (-8, 0, 9), 'neck': (-4, 0, 6)})),
    Cut('walk2', 'Sneak_Walk', [(0, 0), (900, 27)], loop=True, fps=30, mirror=True, lean=always(900, WALKS | {'jaw': (JAW, 0, 0), 'head': (0, 0, 9), 'neck': (2, 0, 6)})),
    Cut('run2', 'Standing_Torch_Run_Forward', [(0, 0), (640, 20)], loop=True, fps=30, mirror=True, lean=always(640, {**STOOP, 'jaw': (18, 0, 0)})),
    Cut('swipeR', 'Standing_Melee_Attack_Downward', [(0, 4), (330, 16), (440, 18.5), (560, 19.6), (660, 27.5), (900, 38), (1300, 60)], live=[[570, 670]], next=760, out=1000, ahead=(0.5, 420, 680), then=(960, 'idle'), lean=gape(1300, 22, JAW, STOOP)),
    Cut('swipeL', 'One_Hand_Club_Combo', [(0, 22), (330, 31), (440, 33.6), (560, 34.6), (660, 41), (820, 47), (1250, 56)], live=[[570, 670]], next=760, out=1000, ahead=(0.45, 420, 680), then=(860, 'idle'), lean=gape(1250, 22, JAW, STOOP)),
    # A bone out of the sack with its free hand, and overarm at you.
    Cut('shoot', 'Throwing', [(0, 18), (380, 41), (600, 51), (690, 58), (770, 64), (980, 78), (1400, 100)], mirror=True, live=[[670, 730]], next=950, out=1000, hand='L', then=(1000, 'idle')),
    # Away from a blade in one bound, its eyes still on it.
    Cut('hop', 'Jump_Backward', [(0, 1), (130, 4), (330, 10), (530, 17), (800, 26)], live=[[130, 140]], then=(560, 'idle')),
    *sleeps(26, JAW),
    *reactions(26, JAW, STOOP),
    Cut('kneel', 'Zombie_Dying', [(0, 40), (900, 48), (1800, 40)], loop=True, fps=30, lean=always(1800, {'jaw': (14, 0, 0)})),
    Cut('die', 'Sword_And_Shield_Death', [(0, 8), (250, 26), (600, 40), (850, 50), (1200, 66)], lean=gape(1200, 30, 12)),
]
