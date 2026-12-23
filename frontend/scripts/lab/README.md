# The asset lab

A cloud session has no graphics card, holds no key, and cannot reach every site. GitHub's machines can, so `lab.yml` does those
three jobs for it. Write the order in `order.json` on your branch, push, start it, fetch the result:

    gh api -X POST repos/wowlegend/crafty/actions/workflows/lab.yml/dispatches -f ref=<your branch>
    git ls-remote origin 'refs/lab/*'                                   # a few minutes later
    git fetch origin <ref> && mkdir -p /tmp/lab && git archive FETCH_HEAD | tar x -C /tmp/lab

Only the jobs whose list is not empty run. Empty the lists before the branch lands. GitHub starts a workflow by hand only once it is on
`main`; a session whose token may not start one adds `push: { branches: [<its branch>], paths: [frontend/scripts/lab/order.json] }` to
`lab.yml` while it works, and takes it out before landing.

- **`fetch`** `[{ "url", "to", "sha256"? }]` downloads files a site gives away. The result's `files.json` has each hash: write it
  into the order (or your recipe) before the file is used. A site that refuses is reported and left alone.
- **`animate`** `[{ "rig" | "skeleton", "name", "prompts": [], "seeds"? }]` makes a two-second move for any skeleton from a sentence,
  with UniMate on a Mac's GPU. Its weights are for non-commercial use, so a file that comes from it is listed in
  `NONCOMMERCIAL.md` and is replaced if Crafty ever charges.
- **`sfx`** `[{ "name", "text", "seconds", "takes"?, "loop"? }]` makes sounds with ElevenLabs (secret `ELEVENLABS_API_KEY`), sealed:
  `CRAFTY_SEAL_KEY=<key file> node scripts/lab/seal.mjs open sfx.sealed sfx.tar`. A game may ship those sounds, nobody may hand
  them out as files, so neither they nor a bank made of them goes into this repository unsealed.
