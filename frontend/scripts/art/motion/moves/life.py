"""What the hero does all day, whatever it holds: stands, walks, runs, stops, turns, jumps, falls, lands, swims, hangs, digs, builds.
A fight's moves (hero.py and the weapons) are laid over these. Every gait begins as the left foot lands, so any two can be mixed."""
from cut import Cut

BODY, PACK, BLADE = 'hero-warden', 'hero-life', (0.12, 0.79)


def gait(name, src, n, ms, **more):
    return Cut(name, src, [(0, 0), (ms, n - 1)], loop=True, gait=True, fps=30, aside=True, **more)


CUTS = [
    Cut('idle', 'Unarmed_Idle_01', [(0, 0), (5100, 153)], loop=True, fps=15),
    # Left to stand: a hand over the eyes to see how far it is, the sword arm's shoulder rubbed, the neck eased, a look about. The weapon stays where it is.
    Cut('easeAhead', 'Looking_3', [(0, 0), (4300, 129)], fps=15, mirror=True, then=(3700, 'idle')),
    Cut('easeShoulder', 'Shoulder_Rubbing', [(0, 10), (3700, 121)], fps=15, then=(3200, 'idle')),
    Cut('easeNeck', 'Neck_Stretching', [(0, 0), (3200, 96)], fps=15, then=(2700, 'idle')),
    Cut('easeLook', 'Unarmed_Idle_Looking_Ver._2', [(0, 20), (5200, 180)], fps=15, then=(4600, 'idle')),
    gait('stroll', 'Standard_Walk', 36, 1167),
    gait('walkF', 'Sword_And_Shield_Walk', 34, 1100),
    gait('walkB', 'Sword_And_Shield_Walk_2', 39, 1267),
    gait('walkL', 'Sword_And_Shield_Strafe_2', 40, 1300),
    gait('walkR', 'Sword_And_Shield_Strafe', 35, 1133),
    gait('runF', 'Sword_And_Shield_Run', 22, 700),
    gait('runB', 'Sword_And_Shield_Run_2', 17, 533),
    gait('runL', 'Jog_Strafe_Left', 22, 700),
    gait('runR', 'Jog_Strafe_Right', 23, 700),
    gait('sprint', 'Sprint_Forward', 16, 500),
    Cut('stop', 'Run_To_Stop_3', [(0, 6), (180, 12), (420, 19), (800, 27)], turned=True, then=(420, 'idle')),
    Cut('turnL', 'Left_Turn_90', [(0, 3), (520, 27)], turned=True),
    Cut('turnR', 'Left_Turn_90', [(0, 3), (520, 27)], mirror=True, turned=True),
    Cut('readyTurnL', 'Sword_And_Shield_Turn', [(0, 0), (560, 28)], turned=True),
    Cut('readyTurnR', 'Sword_And_Shield_Turn_2', [(0, 0), (560, 28)], turned=True),
    Cut('about', 'Sword_And_Shield_180_Turn', [(0, 0), (620, 24)], turned=True),
    Cut('pivot', 'Running_Turn_180', [(0, 1), (520, 20)], turned=True),
    Cut('air', 'Sword_And_Shield_Jump', [(0, 4), (1000, 24)], air=True),
    Cut('drop', 'Falling_Idle', [(0, 0), (700, 21)], loop=True, fps=20, air=True),
    Cut('land', 'Standing_Land_To_Standing_Idle', [(0, 11), (100, 15), (420, 28), (560, 33)], then=(260, 'idle')),
    Cut('landHard', 'Hard_Landing', [(0, 6), (90, 11), (330, 28), (720, 44), (1000, 56)], then=(700, 'idle')),
    Cut('roll', 'Falling_To_Roll', [(0, 16), (520, 42), (700, 52)]),
    Cut('swim', 'Front_Crawl', [(0, 0), (1100, 33)], loop=True, fps=30, air=True),  # these two are written, not recorded: strokes.py
    Cut('tread', 'Tread_Water', [(0, 0), (1800, 54)], loop=True, fps=20, air=True),
    Cut('dive', 'Swimming', [(0, 0), (2233, 67)], loop=True, fps=20, air=True),
    Cut('hang', 'Hanging_Idle', [(0, 0), (4700, 141)], loop=True, fps=15, air=True),
    Cut('climb', 'Climbing_Up_Wall', [(0, 0), (1300, 60)], loop=True, fps=30, air=True),
    # With the arms alone, so the legs may run on (LivingBody.act): `live` is when the hand does it.
    Cut('dig', 'Standing_Melee_Attack_Downward', [(0, 15), (150, 21), (225, 26), (290, 29), (500, 15)], loop=True, live=[[205, 245]]),
    # Out of the pouch with the free hand, and set down at arm's length.
    Cut('place', 'Picking_Up_Object', [(0, 6), (70, 15), (140, 30), (215, 38), (330, 22), (470, 8)], mirror=True, live=[[120, 170]],
        lean=[(0, {}), (140, {'spine': (14, 0, 0), 'chest': (12, -16, 0)}), (220, {'spine': (14, 0, 0), 'chest': (12, -16, 0)}), (470, {})]),
    Cut('use', 'Pick_Up_Item', [(0, 2), (260, 17), (560, 36)], live=[[240, 280]]),
    Cut('throw', 'Throw_Object', [(0, 57), (150, 67), (235, 73), (400, 80), (620, 100)], live=[[205, 245]]),
    Cut('fishCast', 'Fishing_Cast', [(0, 32), (300, 47), (470, 56), (700, 64), (1000, 82)], live=[[430, 480]]),
    Cut('fish', 'Fishing_Idle', [(0, 0), (3533, 106)], loop=True, fps=10),
    Cut('ride', 'Seated_Idle', [(0, 0), (3000, 90)], loop=True, fps=10, stance=2.6, air=True),
]
