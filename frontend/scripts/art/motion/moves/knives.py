"""A knife in each fist: five quick cuts, right, left, both, round and out."""
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-warden', 'hero-knives', 'arm-twin-knives', (0.08, 0.36)
CUTS = [
    Cut('ready', 'Stable_Sword_Outward_Slash', [(0, 0), (900, 6), (1800, 0)], loop=True, fps=30),
    Cut('light1', 'Stable_Sword_Inward_Slash', [(0, 28), (85, 33.5), (160, 39.5), (240, 43), (390, 54)], live=[[85, 160]], next=215, out=170, ahead=(0.45, 20, 160), then=(240, 'ready')),
    Cut('light2', 'Stable_Sword_Inward_Slash', [(0, 28), (75, 33.5), (150, 39.5), (230, 43), (390, 54)], mirror=True, hand='L', live=[[75, 150]], next=205, out=165, ahead=(0.45, 20, 150), then=(240, 'ready')),
    Cut('light3', 'Dual_Weapon_Combo', [(0, 21), (110, 30.5), (180, 35.5), (290, 41), (480, 47)], live=[[110, 180]], next=270, out=220, then=(340, 'ready')),
    Cut('light4', 'Dual_Weapon_Combo', [(0, 43), (100, 50.5), (185, 56), (290, 61), (480, 66)], live=[[100, 185]], next=280, out=220, then=(340, 'ready')),
    Cut('light5', 'Dual_Weapon_Combo', [(0, 68), (170, 77), (260, 81.5), (440, 90), (640, 104)], live=[[170, 260]], next=420, out=350, ahead=(0.3, 60, 260)),
    Cut('heavy', 'Dual_Weapon_Combo', [(0, 58), (110, 63), (180, 66.5), (300, 77.5), (380, 82), (540, 92), (720, 104)], live=[[110, 180], [300, 380]], next=470, out=420, ahead=(0.4, 40, 380)),
    Cut('charge', 'Double_Dagger_Stab', [(0, 33), (700, 34), (1400, 33)], loop=True, fps=30),
    Cut('charged', 'Double_Dagger_Stab', [(0, 33), (110, 36.5), (220, 42), (420, 46), (700, 56)], live=[[110, 220]], next=440, out=390, ahead=(1.6, 0, 200), then=(440, 'ready')),
    Cut('dash', 'Dual_Weapon_Combo', [(0, 22), (100, 30.5), (180, 36), (290, 41), (470, 48)], live=[[100, 180]], next=280, out=230, ahead=(1.3, 0, 200), then=(320, 'ready')),
    Cut('fall', 'Double_Dagger_Stab', [(0, 31), (170, 36.5), (260, 42), (440, 46), (660, 56)], live=[[170, 260]], next=430, out=380, then=(440, 'ready')),
    Cut('counter', 'Dual_Weapon_Combo', [(0, 45), (80, 50.5), (160, 56), (260, 61), (460, 66)], live=[[80, 160]], next=240, out=200, ahead=(0.9, 0, 150), then=(300, 'ready')),
    Cut('riposte', 'Stabbing_2', [(0, 7), (110, 10), (180, 14), (330, 22), (560, 52)], live=[[110, 180]], next=340, out=300, ahead=(0.9, 30, 180), then=(380, 'ready')),
    Cut('finish', 'K_knives_finish', [(0, 1.2), (190, 7.8), (300, 14.4), (480, 21.0), (560, 24.6), (950, 44)], live=[[220, 340], [490, 570]], next=560, out=560, then=(560, 'ready')),
]
