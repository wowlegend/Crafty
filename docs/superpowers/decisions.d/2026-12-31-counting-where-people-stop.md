# Counting where people stop (2026-12-31)

Nobody could say whether a change to the game helped, for nothing was measured. Now a page says fifteen words (`src/data/countWords.ts`): opened, new, the
world drawn, no card, played, first kill, ten minutes, first dawn, first lord, a link made, came by one, an open world, back on day 1, 7 and 30.

- **Totals only.** The browser keeps the day it first came and which words it has said; the server is sent words, and keeps one number a day and word
  (`cloud/tally.ts`). It says so in privacy.html. A player who had worlds before this is only in `opened`.
- **Rates:** `day1` of a day by `new` of the day before; the others by `new` of the same day.
- **Left out:** browsers that a program drives (`navigator.webdriver`), every address but the game's own, and a browser that once opened `?uncounted`.
- **Cost:** a visit is one to three requests; words are gathered 25 seconds a server, so a rush is a few rows. At most 20,000 writes a day.
- **To read it:** Cloudflare's API, `POST /accounts/{account}/workers/durable_objects/namespaces/{Tally's}/query/v2`, `SELECT * FROM counts ORDER BY day, word`. It is not
  on a public address on purpose.
