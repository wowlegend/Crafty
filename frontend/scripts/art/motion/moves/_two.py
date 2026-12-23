"""A weapon for two hands on its way somewhere: how its bearer rests, walks, steps aside and runs with both fists on it. These have the
names life.py gives the same for one hand, so a weapon's pack that holds them takes their place."""
from cut import Cut


def carried(second, spear=False):
    def gait(name, src, n, fps=30, **more):
        ms = round((n - 1) / 30 * 1000)
        return Cut(name, src, [(0, 0), (ms, n - 1)], loop=True, gait=True, fps=fps, aside=True, second=second, pole=spear, **more)

    if spear:
        return [
            Cut('idle', 'Rifle_Idle_4', [(0, 0), (7700, 231)], loop=True, fps=8, second=second, pole=True),
            gait('stroll', 'Walk_With_Rifle_3', 34, 20),
            gait('walkF', 'Walk_With_Rifle_3', 34, 20),
            # Aside and back the point stays where it was: only the legs are those recordings' own.
            gait('walkB', 'Backwards_Rifle_Walk', 39, 20, over='walkF', square=True),
            gait('walkL', 'Great_Sword_Strafe_3', 34, 20, over='walkF', square=True),
            gait('walkR', 'Great_Sword_Strafe', 36, 20, over='walkF', square=True),
            gait('runF', 'Rifle_Run', 21),
            gait('runB', 'Backwards_Rifle_Run', 19, over='runF', square=True),
            gait('runL', 'Great_Sword_Strafe_4', 18, over='runF', square=True),
            gait('runR', 'Great_Sword_Strafe_2', 20, over='runF', square=True),
            gait('sprint', 'Sprint_Forward', 16, over='runF'),
        ]
    return [
        Cut('idle', 'Great_Sword_Idle_5', [(0, 0), (7567, 227)], loop=True, fps=10, second=(second[0], 0.3)),   # it lets one hand go, and lifts it again
        gait('stroll', 'Great_Sword_Walk', 42, 20),
        gait('walkF', 'Great_Sword_Walk', 42, 20),
        gait('walkB', 'Great_Sword_Walk_2', 40, 20),
        gait('walkL', 'Great_Sword_Strafe_3', 34, 20),
        gait('walkR', 'Great_Sword_Strafe', 36, 20),
        gait('runF', 'Great_Sword_Run_2', 19),
        gait('runB', 'Great_Sword_Run', 23),
        gait('runL', 'Great_Sword_Strafe_4', 18),
        gait('runR', 'Great_Sword_Strafe_2', 20),
        gait('sprint', 'Sprint_Forward', 16, over='runF'),
    ]
