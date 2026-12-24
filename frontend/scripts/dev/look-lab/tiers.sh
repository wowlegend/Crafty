# tiers.sh name "pose" hour : high and low side by side
one() { TIER=$4 SCENE=${LAB:-/tmp/draw}/vista2.tsx FILM=8 FPS=1 bash ${LAB:-/tmp/draw}/world.sh $1 "$2" $3; }
one ${1}h "$2" $3 high & one ${1}l "$2" $3 low & wait; bash ${LAB:-/tmp/draw}/sheet.sh ${1}h ${1}l
