#!/bin/sh
# Rebuild the cast into src/render/models: `build-all.sh [who ...]`, every one with no name given (about half a minute each).
# BPY_PYTHON names a Python with the README's packages. who:file[:map size[:triangles before fur[:whose hands]]]
here=$(cd "$(dirname "$0")" && pwd)
models="$here/../../../src/render/models"
py=${BPY_PYTHON:-python3}
all="siltwarden:mob-siltwarden:2048:26000 duskhound:mob-duskhound:1024:9500 ox:mob-ox:1024:8400 boar:mob-boar:1024:10200 spider:mob-spider:1024:11500
grimhound:mob-grimhound:1024:15000 bonehide_bulwark:mob-bonehide:1024:14000 dreadweaver:mob-dreadweaver:1024:14500 marrowspinner:mob-marrowspinner:1024:20000
skitterling:mob-skitterling:1024:11000 husk:mob-husk bonepicker:mob-bonepicker:1024:20000 emberhusk:mob-emberhusk:1024:19500 mossbrute:mob-mossbrute:1024:10300
settler_a:mob-settler-a:1024:11000 settler_b:mob-settler-b:1024:11000 settler_c:mob-settler-c:1024:14000 settler_d:mob-settler-d:1024:14000 smith:hub-smith:1024:10500 guide:hub-guide:1024:11000 merchant:hub-merchant:1024:11500 healer:hub-healer:1024:11000 captain:hub-captain:1024:14500 kid:hub-kid:1024:11000 mother:hub-mother:1024:12500 father:hub-father:1024:12500
storm_pup:pet-storm-pup:1024:8500 storm_youth:pet-storm-youth:1024:8000 storm_grown:pet-storm-grown:1024:6000 cat:pet-cat:512:7000 hen:hub-hen:512:7000
dragon:boss-dragon:2048:42000 gloam:boss-gloam:1024:12500 storm_mother:pet-storm-mother:1024:5000 hero_warden:hero-warden:1536:30500 hero_wayfinder:hero-wayfinder:1536:29500 hero_spellblade:hero-spellblade:1536:29500 hero_tansy:hero-tansy:1536:29000
armour_leather:armour-leather:1024:16000 armour_iron:armour-iron:1024:17600 armour_crystal:armour-crystal:1024:18900 armour_crown:armour-crown:512:4000 armour_dragon_crown:armour-dragon-crown:512:4000 armour_cinder:armour-cinder:1024:18000 armour_dusk:armour-dusk:1024:11300 armour_pale:armour-pale:1024:18300
hat_straw:hat-straw:512:6000 hat_star:hat-star:512:6000 hat_frog:hat-frog:512:6000 hat_wreath:hat-wreath:512:7000 hat_captain:hat-captain:512:6000 hat_antlers:hat-antlers:512:6500
form_comet:form-comet:1024:30000 form_bull:form-bull:1024:17500
form_hawk:form-hawk:1024:24000 form_golem:form-golem:1024:20000 tidewyrm:../../fishing/models/tidewyrm:1024:20000
hand_r:hand-warden-right:1024:9000:warden hand_l:hand-warden-left:1024:9000:warden
hand_r:hand-wayfinder-right:1024:9000:wayfinder hand_l:hand-wayfinder-left:1024:9000:wayfinder
hand_r:hand-spellblade-right:1024:9000:spellblade hand_l:hand-spellblade-left:1024:9000:spellblade
hand_r:hand-tansy-right:1024:9000:tansy hand_l:hand-tansy-left:1024:9000:tansy
coilet:creature-coilet:768:9000 scorchnewt:creature-scorchnewt:768:7300 rimelet:creature-rimelet:768:9000 nimbell:creature-nimbell:768:9000
coffret:creature-coffret:768:9000 coalkid:creature-coalkid:768:5000 runekit:creature-runekit:768:5500 frostkit:creature-frostkit:768:4500
spindyn:creature-spindyn:768:9000 slagrunner:creature-slagrunner:768:7300 shardshell:creature-shardshell:768:9000 stormbell:creature-stormbell:768:9000
lockjaw:creature-lockjaw:768:9000 braziram:creature-braziram:768:5000 jackalumen:creature-jackalumen:768:5500 rimelynx:creature-rimelynx:768:4500
dynamollusk:creature-dynamollusk:1024:14000 calderox:creature-calderox:1024:14000 geodolith:creature-geodolith:1024:14000 tempestine:creature-tempestine:1024:14000
vaultmaw:creature-vaultmaw:1024:14000 pyrehorn:creature-pyrehorn:1024:9000 astralope:creature-astralope:1024:8000 glacimane:creature-glacimane:1024:8000
ashwhale:creature-ashwhale:1024:14000 aurorel:creature-aurorel:1024:8000 orrery:creature-orrery:1024:14000 thunderstilt:creature-thunderstilt:1024:14000"
for pair in $all; do
  IFS=: read -r who name size tris hero <<EOF
$pair
EOF
  if [ $# -gt 0 ]; then case " $* " in *" $who "*) ;; *) continue ;; esac; fi
  HERO=${hero:-warden} "$py" "$here/bake.py" "$who" "$models/$name.glb" --size "${size:-1024}" --tris "${tris:-16000}" | tail -1
done
# What of a hero each suit of armour hides, which either's bake can change.
(cd "$here/../../.." && node scripts/art/armour-hides.mjs) | tail -1
# The Tidewyrm's body is drawn as it swims (src/fishing/serpent.ts), in a hide that repeats along it.
case " ${*:-hide} " in *" hide "*) "$py" "$here/hide.py" "$models/../../fishing/models/tidewyrm-hide.glb" | tail -1 ;; esac
