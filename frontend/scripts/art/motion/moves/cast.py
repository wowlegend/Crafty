"""How the hero works magic. The left hand is the free one, so the one-handed recordings are mirrored: a weapon stays in the right.
Each element has a quick throw, a stance it gathers its great spell in, and the great spell let go; `live` is when the magic leaves."""
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-warden', 'hero-cast', 'arm-militia-sword', (0.12, 0.79)
CUTS = [
    Cut('fire', 'Standing_1H_Magic_Attack_01', [(0, 13), (110, 20), (170, 24), (330, 32), (540, 52)], mirror=True, live=[[135, 180]], next=300, out=230),
    Cut('frost', 'Standing_1H_Magic_Attack_02', [(0, 8), (90, 12), (220, 20), (380, 28), (580, 46)], mirror=True, live=[[110, 220]], next=320, out=250),
    Cut('storm', 'Standing_1H_Cast_Spell_01', [(0, 8), (120, 15), (185, 20), (360, 30), (560, 46)], mirror=True, live=[[140, 190]], next=310, out=240),
    Cut('void', 'Standing_1H_Magic_Attack_03', [(0, 12), (110, 19), (240, 28), (400, 36), (600, 54)], mirror=True, live=[[160, 250]], next=340, out=270),
    Cut('fireGather', 'Standing_2H_Magic_Attack_05', [(0, 27), (700, 45), (1400, 27)], loop=True, fps=20),
    Cut('fireGreat', 'Standing_2H_Magic_Attack_05', [(0, 48), (170, 56), (260, 61), (480, 68), (860, 90)], live=[[210, 290]], next=560, out=480),
    Cut('frostGather', 'Magic_Heal', [(0, 28), (700, 46), (1400, 28)], loop=True, fps=20),
    Cut('frostGreat', 'Standing_2H_Magic_Area_Attack_01', [(0, 21), (230, 32), (330, 37), (560, 46), (960, 68)], live=[[310, 360]], next=640, out=560),
    Cut('stormGather', 'Sword_And_Shield_Casting', [(0, 16), (600, 36), (1200, 16)], loop=True, fps=20),
    Cut('stormGreat', 'Sword_And_Shield_Casting', [(0, 38), (150, 44), (230, 49), (520, 60), (960, 84)], live=[[210, 250]], next=640, out=560),
    Cut('voidGather', 'Wide_Arm_Spell_Casting', [(0, 48), (700, 62), (1400, 48)], loop=True, fps=20),
    Cut('voidGreat', 'Wide_Arm_Spell_Casting', [(0, 60), (170, 67), (270, 72), (500, 80), (900, 98)], live=[[200, 290]], next=600, out=520),
    Cut('awaken', 'Great_Sword_Power_Up', [(0, 4), (420, 40), (900, 90), (1200, 110), (1600, 140)], live=[[880, 960]]),
]
