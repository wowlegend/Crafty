# quad4.sh name "pose" h1 h2 h3 h4 : one place at four hours
n=$1; p=$2; bash ${LAB:-/tmp/draw}/v2.sh ${n}1 "$p" $3 & bash ${LAB:-/tmp/draw}/v2.sh ${n}2 "$p" $4 & wait; bash ${LAB:-/tmp/draw}/v2.sh ${n}3 "$p" $5 & bash ${LAB:-/tmp/draw}/v2.sh ${n}4 "$p" $6 & wait; bash ${LAB:-/tmp/draw}/sheet.sh ${n}1 ${n}2 ${n}3 ${n}4
