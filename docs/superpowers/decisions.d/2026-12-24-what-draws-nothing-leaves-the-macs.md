# Specs that draw nothing leave the Macs (2026-12-24)

The whole browser suite ran on three of the account's five Macs, and a landing waited there for a quarter of an hour, often behind other
work. Fourteen of its twenty-three specs are `blind`: they read the store and the page and make no draw call. With the mouse lock lent
(`2026-12-24-a-lent-mouse-lock.md`), such a page runs at thirty frames a second on a Linux machine with no graphics card, and GitHub lends twenty of
those at once. Tried there, `every-screen` took 4.2 minutes and not 12.6, and eleven of twelve passed as they were; the twelfth had
found a button two pixels into the compass on a small phone.

So `full.yml` has four Linux machines, which take blind specs only, and two Macs, which take what draws first and then help. A changed spec that
draws nothing no longer waits for a Mac on its pull request either (`specs.yml`). The third Mac is free for looks, speed and phones.
