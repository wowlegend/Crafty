#!/usr/bin/env bash
# Whose processor time a robot's leg takes: the page, the card's process, the browser's own, its workers' threads, and this script's.
node tests/robot/run.mjs "$@" > robot.log 2>&1 &
R=$!
while kill -0 $R 2>/dev/null; do
  ps -eo cputimes=,args= | awk '/node tests\/robot/ && !/awk/ {t["node"]+=$1} /--type=/ {match($0,/--type=[a-z-]+/); k=substr($0,RSTART+7,RLENGTH-7); if ($0 ~ /utility-sub-type/) {match($0,/utility-sub-type=[a-zA-Z._]+/); k=k " " substr($0,RSTART+17,RLENGTH-17)} t[k]+=$1} /chrom/ && !/--type=/ && !/awk/ && !/node/ {t["browser"]+=$1} END {for (k in t) printf "%s %d s; ", k, t[k]; print ""}' > now.txt
  G=$(pgrep -f -- '--type=gpu-process' | head -1); P=$(pgrep -f -- '--type=renderer' | head -5 | tr '\n' ' ')
  for p in $G $P; do for t in /proc/$p/task/*; do n=$(cat $t/comm 2>/dev/null); s=$(sed 's/.*) //' $t/stat 2>/dev/null | awk '{print int(($12+$13)/100)}'); echo "$s $n $p"; done; done 2>/dev/null | sort -rn | head -14 > threads.txt
  [ -s now.txt ] && grep -q renderer now.txt && { cp now.txt last.txt; cp threads.txt lastthreads.txt; }
  sleep 1
done
grep -E "^(ok|STOP)" robot.log | cut -c1-120
cat last.txt; cat lastthreads.txt
