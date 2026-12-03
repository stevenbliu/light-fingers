# Cloudflare host (not deployed)
Same game as `server/server.mjs`, on Workers + Durable Objects: `worker.mjs` serves `public/` as static assets and relays `/ws` to one Durable Object per table code (`table.mjs`, class `Table`, wrapping `server/room.mjs`).
The Worker reads the client's `join`, then pipes frames to the table; the table ticks with a 50 ms `setInterval` only while a game runs with someone connected (alarms would be a storage write per tick), and otherwise hibernates. See the comments at the top of `table.mjs`.
Imports are relative (`../server/room.mjs` -> `../server/gen/*.mjs`), so wrangler bundles them as-is; run `npm run build:engine` (and `npm run build:client` for `public/app.js`) first.
Run locally later: `npm run build && npx wrangler dev -c cloudflare/wrangler.jsonc`, then open http://localhost:8787 (needs wrangler, not a project dependency).
Test without wrangler or network: `node cloudflare/test.mjs` (fakes the DO runtime in Node, runs the test/net.mjs checks plus hibernation, eviction and alarm checks).
Differences from Node: no global table/connection caps (each table caps sockets at 12; `busy` if no free code or the table is unreachable); no 20 s ping sweep (the runtime notices dead sockets); a game is lost if the object is evicted while nobody is connected.
Not deployed: no account id, no `wrangler login`. Before a deploy: add wrangler as a devDependency, log in, `wrangler deploy -c cloudflare/wrangler.jsonc`.
