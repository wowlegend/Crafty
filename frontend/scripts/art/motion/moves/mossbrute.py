"""The Moss Brute: a hill that has got up. It walks on its fists, its hook takes the whole body round, and it comes down on you from a leap."""
from _monster import falls, gape, reactions
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'mob-mossbrute', 'mob-mossbrute', None, 0.45
JAW = 6
CUTS = [
    Cut('idle', 'Mutant_Breathing_Idle', [(0, 0), (4840, 121)], loop=True, fps=30),
    Cut('walk', 'Mutant_Walking', [(0, 0), (1720, 43)], loop=True, fps=30),
    Cut('run', 'Mutant_Run', [(0, 0), (1040, 26)], loop=True, fps=30),
    Cut('swipeR', 'Mutant_Punch', [(0, 0), (520, 4.6), (700, 5.4), (830, 11), (1020, 16), (1700, 33)], live=[[710, 830]], next=1100, out=1300, ahead=(0.7, 560, 840), lean=gape(1700, 26, JAW)),
    Cut('swipeL', 'Mutant_Swiping', [(0, 6), (620, 26), (800, 30), (920, 38), (1050, 44), (1400, 56), (1900, 78)], hand='L', live=[[810, 960]], next=1200, out=1400, ahead=(0.5, 600, 940), lean=gape(1900, 30, JAW)),
    Cut('slam', 'Mutant_Jump_Attack', [(0, 2), (560, 11.5), (760, 21), (960, 34), (1040, 44), (1120, 50), (1500, 62), (2300, 104)], live=[[1050, 1130]], next=0, up=0.3, ahead=(0.6, 700, 1100), lean=gape(2300, 34, JAW)),
    Cut('roar', 'Mutant_Roaring', [(0, 6), (700, 32), (1300, 48), (2200, 80), (3300, 118), (4200, 156)], lean=[(0, {'jaw': (6, 0, 0)}), (900, {'jaw': (14, 0, 0)}), (1400, {'jaw': (40, 0, 0)}), (3300, {'jaw': (36, 0, 0)}), (4200, {'jaw': (6, 0, 0)})]),
    *reactions(26, JAW, slow=1.25),
    Cut('kneel', 'Mutant_Dying', [(0, 26), (1200, 31), (2400, 26)], loop=True, fps=30),
    *falls(26, JAW),
    Cut('die', 'Mutant_Dying', [(0, 22), (400, 44), (700, 58), (1000, 74), (1250, 84), (1500, 92)], lean=gape(1500, 34, JAW)),
]
