"""What fire makes of the player: the Shadow Dragon's young kin, in ember red and gold, its crest a line of flame."""
import dragon

APART, FINE, grain = True, dragon.FINE, dragon.grain
MATTER = dragon.painted(
    SCALE='#D8361E', BACK='#A3201A', DEEP='#5E1418', BELLY='#FFC24A', BELLY2='#F09A2E',
    SAIL='#F2641C', SAIL_EDGE='#FFD25A', SPAR='#8E1C1A',
    HORN='#F6E7C6', HORN_TIP='#C2562A', CLAW='#2A1614', SPIKE='#FF7A1C',
    SOCKET='#2A0C08', MAW='#7A1A1A', TONGUE='#D8574A', TOOTH='#FFF6E0',
    EYE='#FFE27A', EMBER='#FF6A1A', FIRE='#FFE08A')


def make():
    return dragon.make('form-comet', scale=.36, lift=0, burning=True)
