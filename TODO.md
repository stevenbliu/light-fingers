# TODO

**Queue**: top is next. When an item is finished it leaves the queue and gets one line in docs/DONE.md.
**Ongoing**: work that never ends. When one comes up, it gets a queue item; it stays listed here.
Rules, measurements and decisions live in docs/DESIGN.md, not here.

## Queue

| # | Task | Done when |
|---|---|---|
| 1 | **Hold'em client**: per-player showdown count, combo stamp, choose the card to give, teammates' hands shown | test:ui covers it |
| 2 | **Pass a card to a teammate** (Hold'em) | bots use it; balance measured |
| 3 | **Hold'em boss tuning**: Whisper, Juggler, Collector are no harder than a plain level under Hold'em | `LF_RULES=holdem node test/bossclear.mjs 40`: every boss below plain |
| 4 | **Tutorial** (engine done; server, client, test:ui left; redo for Hold'em): a guided practice round that teaches by doing: track, mark, distract, swap, catch, watch, showdown | a new player finishes it alone; test:ui plays it through |
| 5 | **Flaky: itch called** in `test:ui all` (passed 2/2 in `cheat` alone) | 5 full runs with no miss |
| 6 | **Reload keeps ?test**: the client rewrites the URL to ?room=X and drops ?test | reload keeps the test hook |
| 7 | **4-player multi test**: `node test/multi.mjs 4`, and rerun 0 ms with the 5000 ms window | both pass |
| 8 | **More content** (C1): characters with a signature skill, card effects, boss art and voices, power-up fusions, rarer shop tiers | each piece balanced by the probes |
| 9 | **Rapier chips** (B4): real physics for stakes and wins | 300 chips at 60 fps, rules untouched |
| 10 | **Human playtest**: a few rounds with people, notes on tells, catch timing, difficulty, confusion | notes written, fixes queued (needs you) |

Rapier (9) needs a new npm package: ask first.

Blocked: the :8090 server (started by another session) runs the old engine; restart it, or use :8092 (`light-fingers-test`). Needs you or that session.

## Ongoing

| Area | Keep true | How to check |
|---|---|---|
| **Balance** | skilled 3-bot crew wins 25-35% of runs; every boss level is harder than a plain one; no power-up far above or below the rest | `node test/balance.mjs n 60 3,4`, `node test/bossclear.mjs 40`, `node test/balance.mjs pow 40 <ids>` |
| **Tells** | every cheat is readable on screen; an attentive player can tell real from fake | `npm run test:ui -- cheat --shots`, and playtests |
| **Bots** | bots play like decent people, not perfect ones (they catch about 80% of cheats now, far above people) | balance probes, playtests |
| **Feel** | key moments have anticipation, impact and sound: swaps, cheats, catches, showdown | look at it, playtests |
| **Less text** | icons and popovers over words; nothing needs reading mid-round | look at it, playtests |
| **Performance** | High stays under 16 ms a frame in software GL; Auto steps down on slow machines | `LF_GL=cpu npm run test:ui -- prefs` |
| **Accessibility** | calm motion, four-colour suits, keyboard for every action, nothing told by colour alone | `npm run test:ui -- prefs`, look at it |
| **Tests** | every new feature gets a scripted moment in test/ui.mjs or a check in test/sim.mjs | `npm test`, `npm run test:ui` |

## Decisions
- Rules stay plain TypeScript: a tick costs microseconds, so WebAssembly would not make the game faster.
- Visual limits are GPU and art tooling, not CPU. So Three.js + GSAP (both free) for looks; WebAssembly only where it does help: Rapier physics.
- Suit roles were dropped for swaps: one swap per street and the cost of giving a card limit the crew instead.
- Poker compare decides the round, not card totals: stealing high cards is no longer always right, and the board helps both sides.
- Hands are shared inside the crew (needed to plan the Hold'em crew combo); his cards and secrets stay hidden.
- Keep the 3D scene (a flat 2D option was compared side by side in public/compare.html and not picked).
