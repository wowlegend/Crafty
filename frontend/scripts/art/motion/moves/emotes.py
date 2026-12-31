"""What a friend says with the body (src/net/ui/emotes.ts), 2.5 s each, and how one sits who has stepped away. The right hand holds a
weapon, so what one hand does the left one does."""
from cut import Cut

BODY, PACK, BLADE = 'hero-warden', 'hero-emotes', (0.12, 0.79)
UNPACKED = {'idle'}     # life.py's own is laid over it


def arm(*keys):
    """The left arm lifted out by `up` degrees, its forearm by `fore`: [(ms, up, fore, ahead)]"""
    return {'arm_L': [(t, (-a, 0, u)) for t, u, _, a in keys], 'fore_L': [(t, (0, 0, f)) for t, _, f, _ in keys]}


CUTS = [
    Cut('idle', 'Unarmed_Idle_01', [(0, 0), (5100, 153)], loop=True, fps=15),
    Cut('say.wave', 'Unarmed_Idle_01', [(0, 0), (2500, 75)], fps=30, then=(2200, 'idle'), lean=[(0, {}), (300, {'head': (0, 6, 8), 'chest': (0, 0, -5)}), (2200, {'head': (0, 6, 8), 'chest': (0, 0, -5)}), (2500, {})],
        also=arm((0, 0, 0, 0), (260, 118, 40, 10), (430, 122, 8, 10), (620, 118, 52, 10), (810, 122, 8, 10), (1000, 118, 52, 10), (1190, 122, 8, 10), (1380, 118, 52, 10), (1570, 122, 8, 10), (1780, 116, 46, 10), (2300, 0, 0, 0), (2500, 0, 0, 0))),
    Cut('say.cheer', 'Standing_Cheering_2', [(0, 24), (300, 42), (560, 54), (820, 44), (1080, 56), (1340, 44), (1600, 56), (1900, 66), (2500, 74)], fps=30, mirror=True, then=(1900, 'idle')),
    Cut('say.help', 'Standing_Yell_2', [(0, 28), (300, 38), (1800, 70), (2500, 82)], fps=30, then=(1900, 'idle')),
    Cut('say.follow', 'Unarmed_Idle_01', [(0, 0), (2500, 75)], fps=30, then=(2200, 'idle'), lean=[(0, {}), (250, {'chest': (4, -14, 0), 'head': (0, 14, 0)}), (2100, {'chest': (4, -14, 0), 'head': (0, 14, 0)}), (2500, {})],
        also=arm((0, 0, 0, 0), (240, 40, 10, 95), (520, 30, 60, 60), (760, 40, 0, 100), (1040, 30, 60, 60), (1280, 40, 0, 100), (1560, 30, 60, 60), (1800, 40, 0, 95), (2300, 0, 0, 0), (2500, 0, 0, 0))),
    Cut('say.thanks', 'Thankful', [(0, 6), (2000, 66), (2500, 80)], fps=30, then=(2200, 'idle')),
    Cut('say.laugh', 'Laughing', [(0, 62), (2100, 165), (2500, 185)], fps=30, then=(2100, 'idle')),
    Cut('say.ready', 'Standing_Thumbs_Up', [(0, 24), (1900, 100), (2500, 125)], fps=30, mirror=True, then=(2100, 'idle')),
    Cut('say.sorry', 'Bashful', [(0, 20), (2100, 85), (2500, 97)], fps=30, then=(2100, 'idle')),
    Cut('away', 'Sitting_Idle', [(0, 0), (3000, 90)], loop=True, fps=10),
]
