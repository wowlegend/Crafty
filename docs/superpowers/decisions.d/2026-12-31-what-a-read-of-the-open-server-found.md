# 2026-12-31: what a read of the open server found

The worlds had been open for an hour when five fresh readers had gone through the server. What is mended here, and why so:

- **A file that is not there costs nothing.** `/assets/*` and `/fonts/*` ran the Worker for every miss, which is a request that is paid for, and nobody
  counts those. The files are Cloudflare's to answer now (`run_worker_first` leaves them out), a miss as well. A limit per address was the other way, but
  a first visit loads hundreds of files, and a school shares one address. Nothing is said of how long a browser keeps them:
  the headers of a folder go with its 404 too, and a page that arrives a second before its files looks for them again. The service worker keeps the real ones for good.
- **Shut means shut.** `OPEN_WORLDS` "no" let nobody new in and left whoever was inside there. Now they are told goodbye within moments.
- **A full world gets nobody new.** One with more than 40,000 blocks costs most to wake, and there is little room left to build in. Whoever asks for it by
  name, because their house is there, still gets in, and so does anybody when no other has room.
- **Who comes back finds their house.** A crowded world takes away what those built who have been gone for a while, as it wakes, and it looked before it knew
  who had woken it.
- **A world that can not open says it is full**, so that whoever asks is sent to another. When what is kept beside its land and its houses is the reason, it opens
  the next time without that, and what was there is put aside under `spoilt`.
- **A chest is kept within three seconds**, at the cost of who used it. What was laid in it had left the bag, and a new version of the game ends a world without a word.
- **A new version of the server is there within half a minute** (`code_update_strategy`): by default Cloudflare may take five, in which a page of the new game and a world
  of the old one do not understand each other. At once would cut everybody off without a word, a shut of the worlds too.
