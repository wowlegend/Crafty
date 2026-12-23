"""The sword, and what every weapon kind shares. Frames are the recording's, at 30 a second."""
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-a', 'hero-sword', 'arm-militia-sword', (0.12, 0.79)
TWO = (-0.11, 0.34)     # the second fist under the first, while the recording's hands are close
CUTS = [
    Cut('ready', 'Sword_And_Shield_Idle_4', [(0, 0), (2533, 76)], loop=True, fps=30),
    Cut('light1', 'Sword_And_Shield_Slash_5', [(0, 12), (120, 16.2), (220, 21), (330, 25), (560, 45)], live=[[120, 220]], next=310, out=250, ahead=(0.62, 40, 240)),
    Cut('light2', 'Sword_And_Shield_Attack', [(0, 18), (110, 20.6), (200, 25), (330, 31), (560, 51)], live=[[110, 200]], next=300, out=240),
    Cut('light3', 'Sword_And_Shield_Slash_4', [(0, 31), (230, 39), (320, 44), (560, 53), (860, 73)], live=[[230, 320]], next=540, out=470, ahead=(0.5, 0, 260), up=0.6),
    Cut('heavy', 'Great_Sword_Slash_2', [(0, 4), (170, 12.5), (260, 16.5), (370, 23), (560, 29), (940, 54)], second=TWO, live=[[260, 370]], next=580, out=510, ahead=(0.5, 160, 380), then=(640, 'ready')),
    Cut('charge', 'Great_Sword_Slash_2', [(0, 10), (900, 12.5), (1800, 10)], second=TWO, loop=True, fps=30),
    Cut('charged', 'Great_Sword_High_Spin_Attack', [(0, 12), (200, 26), (300, 31.5), (400, 36), (620, 42), (1000, 56)], second=TWO, live=[[60, 160], [280, 400]], next=640, out=560, then=(700, 'ready')),
    Cut('dash', 'Sword_And_Shield_Attack', [(0, 13), (140, 20.6), (240, 25.5), (400, 32), (660, 51)], live=[[140, 240]], next=390, out=320, ahead=(1.2, 0, 300)),
    Cut('fall', 'Sword_And_Shield_Attack_2', [(0, 26), (240, 31.5), (330, 37), (560, 44), (900, 70)], live=[[240, 330]], next=600, out=540, air=False, up=0.35),
    Cut('counter', 'Sword_And_Shield_Attack_4', [(0, 6), (90, 13), (120, 15), (210, 20), (330, 24), (620, 39)], live=[[100, 210]], next=340, out=280, ahead=(0.6, 0, 200)),
    Cut('riposte', 'Thrust_Slash', [(0, 12.5), (150, 17.5), (230, 22.5), (400, 25), (520, 26)], live=[[150, 240]], next=480, out=420, ahead=(0.6, 60, 240), then=(420, 'ready')),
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
    Cut('knockF', 'Flying_Back_Death', [(0, 2), (300, 14), (560, 24), (900, 40)], note='struck from the front: goes over backward'),
    Cut('knockB', 'Two_Handed_Sword_Death_2', [(0, 6), (200, 16), (520, 34), (900, 50)]),
    Cut('rise', 'Getting_Up', [(0, 6), (300, 24), (560, 40), (760, 52)], then=(560, 'ready')),
    Cut('die', 'Standing_React_Death_Backward', [(0, 12), (300, 30), (900, 60), (1300, 84)]),
]
