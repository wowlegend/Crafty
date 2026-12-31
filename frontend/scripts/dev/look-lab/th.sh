# NAME x,z,heading HOUR
cd ${REPO:-/tmp/m15/frontend}; export PATH=/opt/node24/bin:$PATH AT=$2 HOUR=$3 DR=${DR:-10}
timeout 280 node scripts/dev/draw.mjs /tmp/draw/third.tsx --finish --out /tmp/draw/$1.png --size ${SIZE:-1280x720} --drawn ${DR:-10} > /tmp/draw/$1.log 2>&1
