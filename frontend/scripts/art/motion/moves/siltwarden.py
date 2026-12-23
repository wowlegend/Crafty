"""The Silt Warden: a doorway that walks. Nothing in it hurries: its arms swing like gates, both fists come down like a lintel, and when it
means the wave it leaves the ground and lands with all its weight."""
from _monster import falls, reactions
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'mob-siltwarden', 'mob-siltwarden', None, 0.4
TALL = 26      # degrees of the brute's stoop it does without: its face is a doorway, and has to be seen
CUTS = [
    Cut('idle', 'Mutant_Breathing_Idle', [(0, 0), (6000, 121)], loop=True, fps=30, upright=TALL),
    Cut('walk', 'Mutant_Walking', [(0, 0), (2000, 43)], loop=True, fps=30, upright=TALL),
    Cut('run', 'Mutant_Run', [(0, 0), (1200, 26)], loop=True, fps=30, upright=TALL),
    Cut('swipeR', 'Heavy_Weapon_Swing', [(0, 40), (420, 56), (620, 66), (760, 74), (900, 84), (1200, 98), (1700, 116)], live=[[700, 860]], next=1000, out=1300, then=(1200, 'idle')),
    Cut('swipeL', 'Smash', [(0, 8), (400, 22), (600, 30), (740, 39), (880, 47), (1500, 66)], mirror=True, hand='L', live=[[560, 720]], next=1000, out=1200, then=(1000, 'idle')),
    Cut('slam', 'Mutant_Flexing_Muscles', [(0, 32), (600, 54), (880, 62), (1000, 71), (1300, 84), (1700, 96), (2300, 126)], live=[[940, 1040]], next=0, upright=TALL),
    Cut('stamp', 'Mutant_Jump_Attack', [(0, 2), (540, 11.5), (780, 21), (990, 34), (1090, 44), (1150, 50), (1600, 62), (2300, 104)], live=[[1100, 1180]], next=0, up=0.5),
    Cut('roar', 'Mutant_Roaring', [(0, 6), (700, 32), (1300, 48), (2200, 80), (3300, 118), (4200, 156)], upright=TALL),
    *reactions(0, 0, slow=1.35),
    # Out of the silt it unfolds, and says so.
    Cut('wake', 'Mutant_Roaring', [(0, 6), (900, 10), (1400, 32), (1700, 48), (2300, 78), (3200, 118), (4000, 156)],
        lean=[(0, {'spine': (34, 0, 0), 'chest': (26, 0, 0), 'head': (22, 0, 0)}), (500, {'spine': (32, 0, 0), 'chest': (24, 0, 0), 'head': (20, 0, 0)}), (1250, {}), (4000, {})], upright=TALL),
    # Its crust is rung off it: it folds over what was under there, and has to find itself again.
    Cut('crack', 'Mutant_Dying', [(0, 14), (180, 34), (420, 46), (800, 49), (1200, 34), (1700, 12)], upright=TALL),
    Cut('kneel', 'Mutant_Dying', [(0, 26), (1400, 31), (2800, 26)], loop=True, fps=30, upright=TALL),
    *falls(0, 0),
    Cut('die', 'Mutant_Dying', [(0, 22), (500, 44), (850, 58), (1200, 74), (1450, 84), (1700, 92)]),
]
