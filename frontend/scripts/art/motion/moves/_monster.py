"""What every monster on two legs does alike: gives the way it was struck, staggers two steps."""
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
