# Light Fingers

A co-op browser card heist for 1-4 players (bots fill the table to three). The Croupier shows his hand, then shuffles it among decoys: track his cards, swap yours for his under his nose while your crew distracts him, and catch him when he cheats back. A Hold'em-style board turns over three streets; the showdown is a poker compare.

**Play:** https://light-fingers.stevenbliu.workers.dev (open a table, share the four-letter code)

## Run it locally
```
npm install
npm run build
npm start            # http://localhost:8090
```

## Tests
- `npm test`: rules and bots (test/sim.mjs) and the server protocol (test/net.mjs)
- `npm run test:ui`: the real page in headless Chrome, with scripted moments and full bot-played runs
- `npm run test:cf`: the Cloudflare host against a faked Durable Object runtime

## How it is built
- `engine/`: deterministic TypeScript rules (50 ms ticks, seeded); each seat only ever sees its own view
- `server/`: Node WebSocket host; `cloudflare/`: the same game on Workers + Durable Objects (`npm run deploy`)
- `client/`: Three.js table and croupier, DOM HUD
- Design notes and numbers: [docs/DESIGN.md](docs/DESIGN.md); work queue: [TODO.md](TODO.md)
