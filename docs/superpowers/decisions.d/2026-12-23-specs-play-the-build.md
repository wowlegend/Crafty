# 2026-12-23: the play specs run on the build players get

They ran on the dev server, which sends a page some hundreds of modules one by one, with React's development build. A
player gets a bundle. `vite build --mode e2e` is that bundle with React's production build, the test bridge
(`import.meta.env.DEV` is true in it) and unminified names, and it takes four seconds. A path a spec imports in the page,
such as `/src/net/role.js`, is a chunk under that name onto the very module the game runs, so the specs did not change.
`E2E_DEV=1` still plays the source from the dev server.
