# A village that friends keep together (Dec 31): open to everyone

A friend's world lives in the host's browser, so it stands still when the host is away. A village is a world as those open to strangers are,
with the same server and the same nights, that nobody is sent to: only its link opens it (`?open=own-` and twelve letters nobody guesses).
Whoever has the link builds on while the others are away.

- **What is new:** `Hall.own` gives out the names and knows them, so that a guess wakes nothing. In a village all of it is everybody's
  (`makeRules` with `ours`): friends change each other's walls and open each other's chests. Holes do not close again, and nothing goes
  because its builder has been away. The middle of the village is still nobody's to build on, and no mission runs there.
- **The clock stops while nobody is there**, so no night is lost asleep, and an empty village costs only the room it takes.
- **Money:** a purse of its own, half a dollar a day (kept heroes give it up: a day is still eight dollars at most) and at most ten in a month, inside the fifty for all: a friend's door, which opens by code
  today, pays nothing for it, and the open worlds shut so much sooner at most. A household has ten cents a day and makes three villages a day. Measured with
  `village.mjs --minutes 6`: four friends who walk and build cost $0.0106 an hour, so an hour a day is 32 cents a month for the four, and
  ten dollars in a month are some 940 such hours: about thirty villages that play an hour a day. More needs more money.
- **Switch:** `VILLAGES` in `wrangler.jsonc`, "yes" since December 31: Kevin was asked with the cost and its limits, and said "Open the villages". With "no" no page
  shows them and a link says that they are closed.
- **Tried by** `scripts/cloud/village.mjs` against a real server at every change to the server, and against the live site by three machines, one after the other
  (`village-there.mjs`, the label `there`).

What it has, so that it could be opened:

- **Whoever started it** is the first who came in (`starter`, a row of its people: the browser's own number, so another browser of theirs is a
  friend as any other). They may ask somebody to leave for good, change the link, go back to a copy, and end the village; one wish in two and a half seconds, for
  each costs the day.
- **To put somebody out** changes the link too, and whoever was there before still comes in by an old one: friends who are away are not locked out, and he does not
  come back by another name, nor by a second device whose one look in it was for that day: an old link is good only for who started the village and who has played there ten
  minutes. A device that he really played on takes another new link, and the question says so. **A new link by itself** is stricter: who is not there at that moment needs it, for one who took something down and
  left is in nobody's sight. The old link is shut before the new one is asked for, twelve a day; when there is none to be had nobody new comes in till the next day.
- **Copies**, each packed into one row (`cloud/copies.ts`): one is taken when something changed since the last, as somebody comes to a village where nobody was
  and every hour while friends are there. (One in twenty hours, as it was first, had only the first block of a first evening.) At most nine are kept (`worthKeeping`):
  the last two, the first of each of three days, the three after which the most was lost in thirty days, and the one they last went back to. By the greatest loss and not by
  the most blocks, for a heap of rubbish has the most blocks too; to push out the copy from before a loss somebody has to build and break as much three times over. To go back keeps a copy of what
  stood until then first; four times a day, for it writes a row for each block that differs.
- **A start that broke off** counts once: a household that asked for a new village and never got into it is given that one again. So a village does not say its name to one it does not let in.
- **After a year and a half with nobody there** it goes, with its links and copies; one that nobody ever got into, after a day.
- **Switched off**, its link says that the villages are closed.
- **A page that nobody sits at goes home** (Dec 31, the open worlds' too): five tabs left open overnight used up every village's day. After a quarter of an hour with no key, mouse, finger
  or controller the page leaves by itself (`src/net/handsOff.ts`) and a press brings it back; whoever stood quite still for twenty minutes is sent home by the server.
- No report counts there: friends' own has somebody who looks after it.

Left: whoever loses the browser they started it in can look after it no longer. A village that is full stays full until somebody takes something down.
