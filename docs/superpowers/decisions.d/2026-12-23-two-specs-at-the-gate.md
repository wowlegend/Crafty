# 2026-12-23: two play specs hold a landing, not eleven

Between 04:50 and 08:07Z ci.yml ran on 47 cars and 168 pushes. Ten cars were red: five on logic, five on lint and types.
No car was red on a play spec, while the six groups of them took 27 of a line's machines, and the slowest one (3 to 4
minutes on a slow machine, 2 on a quick one) was most of what a ready change waited for. So a car now plays only the smoke
and the save spec, beside the build that must boot. The others run on main after the landing with the rest, on a real GPU,
and the guard finds what they find. What is given up: a landing that breaks the panels or the forge is live until the full
suite says so. The logic tests are dealt over three machines, so they no longer end last.
