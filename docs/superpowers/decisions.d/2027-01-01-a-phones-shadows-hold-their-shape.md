# A phone's shadows hold their shape

A phone's one shadow map was 512 points over 80 metres: six to a metre, so a post's shadow fell between them, a table threw
none on the flags beneath it, and sun leaked in lines where a wall meets a roof. It is 1024 now, as fine as a tablet's for each metre.
What a shadow map costs is the shapes drawn into it, and those are the same; it is drawn at most thirty times a second
(`render/shadowSchedule.ts`), depth alone.

`npm run draw` draws each tier with its own map now; it gave all of them a tablet's, which is how this went unseen.
