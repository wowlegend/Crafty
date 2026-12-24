# far4.sh name "pose" h1 h2 h3 h4: as quad4, but long enough for the horizon's mountains to come
one() { SCENE=${LAB:-/tmp/draw}/vista2.tsx FILM=${FR:-8} FPS=1 bash ${LAB:-/tmp/draw}/world.sh $1 "$2" $3; }
n=$1; p=$2; one ${n}1 "$p" $3 & one ${n}2 "$p" $4 & wait; [ -n "$5" ] && { one ${n}3 "$p" $5 & one ${n}4 "$p" ${6:-0} & wait; }; bash ${LAB:-/tmp/draw}/sheet.sh ${n}1 ${n}2 $([ -n "$5" ] && echo ${n}3 ${n}4)
