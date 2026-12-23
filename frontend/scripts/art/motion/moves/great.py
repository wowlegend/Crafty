"""The great sword: both hands, the whole back in it. Its times are the sword's, half as long again."""
from _two import carried
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-warden', 'hero-great', 'arm-gravecleaver', (0.14, 0.96)
TWO = (-0.17, 0.42)
CUTS = [
    *carried(TWO),
    Cut('ready', 'Great_Sword_Idle', [(0, 0), (2000, 60)], loop=True, fps=30, second=TWO),
    Cut('light1', 'Great_Sword_Slash_5', [(0, 9), (175, 15.4), (300, 21), (440, 25), (810, 38)], second=TWO, live=[[175, 300]], next=450, out=370, ahead=(0.6, 60, 320), then=(560, 'ready')),
    Cut('light2', 'Great_Sword_Slash', [(0, 15), (165, 21.5), (305, 30.5), (460, 36), (810, 52)], second=TWO, live=[[165, 305]], next=450, out=370, ahead=(0.5, 40, 300), then=(600, 'ready')),
    Cut('light3', 'Great_Sword_Slash_4', [(0, 13), (330, 22.3), (450, 27.5), (760, 34), (1000, 39), (1300, 44)], second=TWO, live=[[330, 450]], next=780, out=690, ahead=(0.5, 200, 460), then=(860, 'ready')),
    Cut('heavy', 'Great_Sword_Slash_4', [(0, 57), (380, 73.5), (530, 82.5), (840, 90), (1360, 106)], second=TWO, live=[[380, 530]], next=850, out=740, ahead=(0.6, 200, 540)),
    Cut('charge', 'Great_Sword_Slash_4', [(0, 57), (1000, 59), (2000, 57)], second=TWO, loop=True, fps=30),
    Cut('charged', 'Great_Sword_High_Spin_Attack', [(0, 8), (110, 10.5), (230, 15.5), (420, 27), (470, 29), (640, 36), (960, 42), (1420, 56)], second=TWO, live=[[110, 230], [470, 640]], next=960, out=840, ahead=(0.8, 0, 640)),
    Cut('dash', 'Great_Sword_Slide_Attack', [(0, 17), (190, 32), (350, 46), (560, 53), (950, 64)], second=TWO, live=[[190, 350]], next=560, out=470, ahead=(0.8, 0, 350)),
    Cut('fall', 'Great_Sword_Jump_Attack', [(0, 22), (330, 30), (460, 39), (840, 49), (1300, 65)], second=TWO, live=[[330, 460]], next=850, out=760, up=0.3),
    Cut('counter', 'Great_Sword_Slash_3', [(0, 3), (140, 9.5), (290, 17), (480, 24), (900, 43)], second=TWO, live=[[140, 290]], next=480, out=400, ahead=(1.0, 0, 280), then=(520, 'ready')),
    Cut('riposte', 'Upward_Thrust', [(0, 14), (200, 20), (330, 25), (640, 31), (1050, 52)], second=(-0.17, 9), live=[[200, 330]], next=690, out=600, ahead=(0.7, 80, 330), then=(720, 'ready')),
    Cut('finish', 'K_great_finish', [(0, 3.6), (390, 15.0), (540, 24.0), (900, 33.6), (1300, 57)], second=(-0.12, 0.3), live=[[440, 560]], next=900, out=900, then=(900, 'ready')),
]
