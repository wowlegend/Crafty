# Night 1's flame drain stays

**Night 1's flame keeps its drain at a quarter per 9 marcher-seconds (36 to a douse, item 852).** Ten J1 takes
since that change all dipped the flame and held it at dawn: 19.6, 28.1, 21.3, 33.0, 28.1 and 25.8 marcher-seconds on
13687fc9, 13ad9c2b and 36c3531c (on main), and 19.4, 20.7, 31.4 and 12.3 on #158's heads 04dbb28e and ea6a6b6b,
whose diff touches no night code (beacon fade, the dragon's look). None reached 36, so 1/40, which would flatten
the dip on quiet nights, is not needed. REVIEW:first-night:flame-douse-margin closes when #158 lands, since its heads
then join main's history. Reflection: J1 runs only on a PR that touches night paths, so "ten takes on main" counts PR
heads that reached main; an acceptance on a played instrument names the heads it reads, not a branch.
