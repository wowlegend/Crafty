"""What every monster on two legs does alike: gives the way it was struck, staggers two steps, is thrown, lies, gets up."""
from cut import Cut


def always(end, turns):
    """The same turns all through a clip: a stoop, a hanging jaw."""
    return [(0, turns), (end, turns)]


def gape(end, mouth, rest, turns=None):
    """A jaw that is flung open as the blow lands and shuts again, on top of `turns`."""
    t = turns or {}
    return [(0, {**t, 'jaw': (rest, 0, 0)}), (90, {**t, 'jaw': (mouth, 0, 0)}), (end, {**t, 'jaw': (rest, 0, 0)})]


def reactions(mouth=24, rest=8, turns=None, slow=1.0):
    """flinch* are laid over whatever plays, stagger* take the body. `slow`: a heavy body answers later and longer."""
    ms = lambda *v: [round(x * slow) for x in v]
    out = []
    for side, src, a, b, c in (('F', 'Standing_React_Small_From_Front', 1, 8, 28), ('B', 'Standing_React_Small_From_Back', 1, 6, 20), ('L', 'Standing_React_Small_From_Left', 1, 7, 23), ('R', 'Standing_React_Small_From_Right', 1, 7, 23)):
        t = ms(0, 80, 350)
        out.append(Cut('flinch' + side, src, list(zip(t, (a, b, c))), lean=gape(t[-1], mouth, rest, turns)))
    for side, src, a, b, c in (('F', 'Standing_React_Large_From_Front', 2, 9, 30), ('B', 'Standing_React_Large_From_Back', 3, 14, 60), ('L', 'Standing_React_Large_From_Left', 3, 13, 46), ('R', 'Standing_React_Large_From_Right_3', 3, 13, 48)):
        t = ms(0, 150, 800)
        out.append(Cut('stagger' + side, src, list(zip(t, (a, b, c))), aside=side in 'LR', then=(round(430 * slow), 'idle'), lean=gape(t[-1], mouth, rest, turns)))
    return out


def lies(rest=8, turns=None, slow=1.0):
    """Down where it stands, asleep on its back, by day (game/wildLife.ts): the way it gets up, the other way round."""
    t = lambda ms: round(ms * slow)  # noqa: E731
    breath = lambda k: {**(turns or {}), 'jaw': (rest + 7 + 4 * k, 0, 0), 'chest': (-2.6 * k, 0, 0), 'head': (0, 9 + 2 * k, 0)}  # noqa: E731
    return [
        Cut('lieDown', 'Zombie_Stand_Up', [(0, 94), (t(700), 70), (t(1500), 42), (t(2500), 8)], lean=[(0, {**(turns or {}), 'jaw': (rest, 0, 0)}), (t(2500), breath(0))]),
        Cut('sleep', 'Zombie_Stand_Up', [(0, 8), (t(4200), 8.4)], loop=True, fps=10, lean=[(0, breath(0)), (t(1700), breath(1)), (t(2300), breath(.85)), (t(4200), breath(0))]),
    ]


def falls(mouth=24, rest=8, turns=None, sleeps=True):
    g = lambda end: gape(end, mouth, rest, turns)
    return [
        Cut('launch', 'Flying_Back_Death', [(0, 2), (300, 12)], lean=g(300)),
        Cut('knockdown', 'Zombie_Death', [(0, 38), (260, 50), (420, 59), (800, 80)], lean=g(800)),
        Cut('rise', 'Zombie_Stand_Up', [(0, 8), (500, 42), (900, 70), (1200, 94)], then=(900, 'idle'), lean=g(1200)),
        *(lies(rest, turns) if sleeps else []),
    ]
