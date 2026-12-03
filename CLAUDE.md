# Light Fingers

Co-op browser poker heist: the crew tracks the Croupier's cards through a shuffle, swaps cards 1-for-1 while teammates distract him, and watches/catches him cheating back. Hold'em-style board turns 3/1/1; showdown is a poker compare.

- Rules, numbers, decisions: docs/DESIGN.md. Work queue: TODO.md (queue + Ongoing). History: docs/DONE.md.
- Keep TODO.md current as you work (see ~/.claude/CLAUDE.md).

## Layout
- engine/ deterministic TypeScript (50 ms ticks, seeded). Clients and bots only see `view(seat)`; never leak another seat's secrets.
- server/ Node `ws` host (server.mjs, room.mjs; options `speed`, `autoplay` for tests). server/gen/ is built output.
- client/ Three.js 3D stage (scene3d.ts) over a 2D overlay (scene.ts), HUD (hud.ts), glue (main.ts), settings (settings.ts, prefs.ts). The 3D look is chosen; public/compare.html is a kept 2D comparison.
- cloudflare/ Workers + Durable Objects host, live at https://light-fingers.stevenbliu.workers.dev, deployed on the free plan with `npm run deploy` (user-approved 2026-12-02); repo github.com/stevenbliu/light-fingers is public.

## Commands
- Build: `npm run build`; typecheck: `npx tsc --noEmit`.
- Tests: `npm test` (sim, holdem, tutorial, net); `npm run test:ui -- [holdem|cheat|showdown|prefs|runs N] [--shots]` (headless Chrome, server in-process at 1-8x).
- Balance (bots): `node test/balance.mjs n 60 3,4`, `node test/balance.mjs pow 40 <ids>`, `node test/bossclear.mjs 40`.
- Manual look only: launch entry `light-fingers-test` on :8092. :8090 belongs to another session: don't stop it.

## Gotchas
- npm needs `--` before test args.
- Headless tests use the real GPU (ANGLE D3D11, about 3.5x faster); `LF_GL=cpu` forces software GL for the weak-GPU frame budget.
- Headless tabs need `Page.bringToFront` + focus emulation or they draw no frames.
- The `?test` hook `window.__lf` holds the Three.js scene: never return it through `Runtime.evaluate` (return plain values).
- Two rule sets: Hold'em (default; each player's 2 + board vs his 2 + board, crew combo) and Classic (one crew hand). The UI tests deal Classic unless they say otherwise; `LF_RULES=holdem` switches the bot scripts.
- Rounds are won on poker strength; points only count toward the level target. Measure bosses by level clears (test/bossclear.mjs), not round wins.
- In inline patch scripts avoid `\'` escapes; reword instead.

## Targets
- Skilled 3-bot crew wins 25-35% of runs; every boss level is harder than a plain one.
- High quality under 16 ms a frame in software GL (`LF_GL=cpu npm run test:ui -- prefs`).
