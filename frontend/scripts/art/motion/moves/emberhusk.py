"""The Ember Husk: a furnace on legs. It runs at you with its arms wide and tears with both, one after the other."""
from _monster import always, falls, gape, reactions
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'mob-emberhusk', 'mob-emberhusk', None, 0.34
JAW = 8
WIDE = [(0, {'jaw': (18, 0, 0)}), (400, {'jaw': (26, 0, 0)}), (800, {'jaw': (18, 0, 0)})]
CUTS = [
    Cut('idle', 'Mutant_Breathing_Idle', [(0, 0), (2900, 121)], loop=True, fps=30, lean=always(2900, {'jaw': (JAW, 0, 0)})),
    Cut('walk', 'Orc_Walk', [(0, 0), (1150, 36)], loop=True, fps=30, lean=always(1150, {'spine': (8, 0, 0), 'head': (-8, 0, 0), 'jaw': (12, 0, 0)})),
    Cut('run', 'Zombie_Running', [(0, 0), (800, 24)], loop=True, fps=30, lean=WIDE),
    Cut('swipeR', 'Mutant_Swiping', [(0, 8), (320, 22), (440, 28), (560, 30.5), (660, 39), (800, 46), (1250, 72)], mirror=True, live=[[570, 670]], next=760, out=1000, ahead=(0.6, 420, 680), then=(960, 'idle'), lean=gape(1250, 34, JAW)),
    Cut('swipeL', 'Mutant_Swiping', [(0, 8), (320, 22), (440, 28), (560, 30.5), (660, 39), (800, 46), (1250, 72)], hand='L', live=[[570, 670]], next=760, out=1000, ahead=(0.6, 420, 680), then=(960, 'idle'), lean=gape(1250, 34, JAW)),
    Cut('slam', 'Mutant_Jump_Attack', [(0, 3), (420, 12), (620, 22), (800, 35), (880, 45), (960, 51), (1250, 62), (1800, 98)], live=[[890, 980]], up=0.35, ahead=(1.0, 600, 950), then=(1450, 'idle'), lean=gape(1800, 40, JAW)),
    # A fistful of its own fire, overarm.
    Cut('lob', 'Throwing', [(0, 18), (400, 41), (620, 51), (710, 58), (790, 64), (1000, 78), (1400, 100)], live=[[690, 750]], next=950, out=1000, then=(1000, 'idle'), lean=gape(1400, 30, JAW)),
    Cut('roar', 'Zombie_Scream', [(0, 6), (500, 23), (900, 34), (1700, 56), (2300, 80)], lean=[(0, {'jaw': (8, 0, 0)}), (500, {'jaw': (12, 0, 0)}), (900, {'jaw': (44, 0, 0)}), (1700, {'jaw': (40, 0, 0)}), (2300, {'jaw': (8, 0, 0)})]),
    *reactions(30, JAW),
    Cut('kneel', 'Zombie_Dying', [(0, 40), (900, 48), (1800, 40)], loop=True, fps=30, lean=always(1800, {'jaw': (16, 0, 0)})),
    *falls(30, JAW),
    Cut('die', 'Zombie_Stumbling', [(0, 46), (300, 60), (700, 76), (1000, 90), (1250, 104)], face=-90, lean=gape(1250, 40, 14)),
]
