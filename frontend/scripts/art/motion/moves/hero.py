"""What the hero does whatever it holds: guards, parries, dodges, is hit, falls, dies. A weapon's own pack is laid over this one."""
from cut import Cut

BODY, PACK, BLADE = 'hero-warden', 'hero', (0.12, 0.79)
UNPACKED = {'ready'}    # every weapon has its own
TWO = (-0.11, 0.34)
CUTS = [
    Cut('ready', 'Sword_And_Shield_Idle_4', [(0, 0), (2533, 76)], loop=True, fps=30),
    Cut('guard', 'Great_Sword_Blocking_2', [(0, 0), (967, 29)], loop=True, fps=30, second=TWO),
    Cut('guardHit', 'Great_Sword_Impact_2', [(0, 2), (90, 9), (400, 28)], second=TWO, then=(300, 'guard')),
    Cut('guardBreak', 'Great_Sword_Impact_5', [(0, 5), (120, 13), (500, 22), (900, 36)], second=TWO, then=(600, 'ready')),
    Cut('parry', 'Great_Sword_Slash_3', [(0, 8.5), (110, 13), (190, 17), (420, 22), (520, 24)], second=TWO, then=(300, 'ready')),
    Cut('dodgeF', 'Quick_Roll_To_Run', [(0, 2), (420, 28), (560, 36)], then=(460, 'ready')),
    Cut('dodgeB', 'Standing_Dodge_Backward', [(0, 6), (120, 14), (330, 30), (480, 42)], then=(280, 'ready')),
    Cut('dodgeL', 'Standing_Dodge_Left', [(0, 5), (110, 11), (300, 21), (460, 29)], aside=True, then=(280, 'ready')),
    Cut('dodgeR', 'Standing_Dodge_Right', [(0, 5), (110, 11), (300, 21), (460, 29)], aside=True, then=(280, 'ready')),
    Cut('hurtF', 'Sword_And_Shield_Impact_3', [(0, 2), (90, 9), (420, 29)]),
    Cut('hurtB', 'Standing_React_Small_From_Back', [(0, 1.5), (90, 6), (420, 20)], then=(200, 'ready')),
    Cut('hurtL', 'Standing_React_Small_From_Left', [(0, 1.5), (90, 7), (420, 23)], then=(200, 'ready')),
    Cut('hurtR', 'Standing_React_Small_From_Right', [(0, 1.5), (90, 7), (420, 23)], then=(200, 'ready')),
    Cut('reelF', 'Standing_React_Large_From_Front', [(0, 2), (130, 8), (700, 30)], then=(380, 'ready')),
    Cut('reelB', 'Standing_React_Large_From_Back_2', [(0, 2), (130, 7), (700, 30)], then=(380, 'ready')),
    Cut('reelL', 'Standing_React_Large_From_Left_2', [(0, 2), (130, 8), (700, 30)], aside=True, then=(380, 'ready')),
    Cut('reelR', 'Standing_React_Large_From_Right', [(0, 2), (130, 8), (700, 30)], aside=True, then=(380, 'ready')),
    Cut('knockF', 'Flying_Back_Death', [(0, 2), (300, 14), (560, 24), (900, 40)]),  # struck from the front: goes over backward
    Cut('knockB', 'Two_Handed_Sword_Death_2', [(0, 6), (200, 16), (520, 34), (900, 50)]),
    Cut('rise', 'Getting_Up', [(0, 6), (300, 24), (560, 40), (760, 52)], then=(560, 'ready')),
    Cut('die', 'Standing_React_Death_Backward', [(0, 12), (300, 30), (900, 60), (1300, 84)]),
]
