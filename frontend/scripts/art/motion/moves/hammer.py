"""The hammer: slow to raise, impossible to stop, and it takes the body with it."""
from _two import carried
from cut import Cut

BODY, PACK, WEAPON, BLADE = 'hero-warden', 'hero-hammer', 'arm-masons-maul', (0.45, 0.65)
TWO = (-0.27, 0.5)
CUTS = [
    *carried(TWO),
    Cut('ready', 'Two_Hand_Club_Combo', [(0, 0), (1500, 3), (3000, 0)], loop=True, fps=30, second=TWO),
    Cut('light1', 'Two_Hand_Club_Combo', [(0, 27), (205, 42), (375, 55), (560, 62), (950, 70)], second=TWO, live=[[205, 375]], next=530, out=430, ahead=(0.5, 60, 380), then=(660, 'ready')),
    Cut('light2', 'Two_Hand_Club_Combo', [(0, 101), (190, 113.5), (340, 124), (540, 131), (950, 150)], second=TWO, live=[[190, 340]], next=510, out=410, ahead=(0.5, 40, 340), then=(620, 'ready')),
    Cut('light3', 'Two_Hand_Club_Combo', [(0, 67), (390, 81), (540, 89), (960, 93), (1460, 97)], second=TWO, live=[[390, 540]], next=920, out=800, ahead=(0.4, 200, 540), then=(940, 'ready')),
    Cut('heavy', 'Heavy_Weapon_Swing', [(0, 50), (440, 71.5), (630, 82), (990, 95), (1600, 122)], second=TWO, live=[[440, 630]], next=990, out=870, ahead=(0.4, 200, 630), then=(1050, 'ready')),
    Cut('charge', 'Heavy_Weapon_Swing', [(0, 66), (1100, 67.5), (2200, 66)], second=TWO, loop=True, fps=30),
    Cut('charged', 'Great_Sword_Jump_Attack', [(0, 14), (340, 29), (540, 40), (1020, 50), (1670, 65)], second=TWO, live=[[340, 540]], next=1090, out=950, up=0.5, ahead=(0.6, 0, 500), then=(1200, 'ready')),
    Cut('dash', 'Great_Sword_Slide_Attack', [(0, 19), (240, 32), (410, 46), (660, 53), (1100, 64)], second=TWO, live=[[240, 410]], next=650, out=540, ahead=(0.6, 0, 410), then=(700, 'ready')),
    Cut('fall', 'Standing_Melee_Run_Jump_Attack', [(0, 43), (410, 49.5), (560, 54), (1020, 68), (1530, 98)], second=TWO, live=[[410, 560]], next=1020, out=920, up=0.2, then=(1080, 'ready')),
    Cut('counter', 'Great_Sword_Slash', [(0, 15), (170, 21.5), (340, 31), (560, 37), (1050, 54)], second=TWO, live=[[170, 340]], next=560, out=480, ahead=(0.9, 0, 330), then=(620, 'ready')),
    Cut('riposte', 'Two_Hand_Club_Combo', [(0, 71), (255, 81), (410, 89), (820, 93), (1300, 97)], second=TWO, live=[[255, 410]], next=820, out=710, ahead=(0.5, 60, 410), then=(850, 'ready')),
    Cut('finish', 'K_hammer_finish', [(0, 3.6), (420, 15.6), (580, 24.0), (800, 31.5), (1300, 60)], second=(-0.24, 0.4), live=[[500, 640]], next=800, out=800, then=(800, 'ready')),
]
