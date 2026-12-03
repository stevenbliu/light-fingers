# TODO

**Queue**: top is next. When an item is finished it leaves the queue and gets one line in docs/DONE.md.
**Ongoing**: work that never ends. When one comes up, it gets a queue item; it stays listed here.
Rules, measurements and decisions live in docs/DESIGN.md, not here.

## Queue

| # | Task | Done when |
|---|---|---|
| 1 | **Multi-player playtest script and lag test** (C3): several pages, one table, added delay | net and UI checks pass at 150 ms lag |
| 2 | **Showdown that scores card by card** (B3), and a skip for long animations | each phase can be sped up or skipped |
| 3 | **Vice scenes in play** (D2): the 8 vice scenes in client/props.ts trigger at the owner's seat when ordered | each vice plays in a live game, checked by test:ui |
| 4 | **A real palm** (B2): his hand visibly palms a card in the shuffle | a palm reads as a palm with no HUD text |
| 5 | **Minigames inside the scene** (B7), not in a panel | looks like part of the table |
| 6 | **More content** (C1): characters with a signature skill, card effects, boss art and voices, power-up fusions, rarer shop tiers | each piece balanced by the probes |
| 7 | **Rapier chips** (B4): real physics for stakes and wins | 300 chips at 60 fps, rules untouched |
| 8 | **Human playtest**: a few rounds with people, notes on tells, catch timing, difficulty, confusion | notes written, fixes queued (needs you) |

In progress (agents, 2026-12-02): 1 (multiplayer test), 2-5 in order (scene). Next wave: 6, then 7 (needs a new npm package: ask first).

Blocked: the :8090 server (started by another session) runs the old engine; restart it, or use :8092 (`light-fingers-test`). Needs you or that session.

## Ongoing

| Area | Keep true | How to check |
|---|---|---|
| **Balance** | skilled 3-bot crew wins 25-35% of runs; every boss level is harder than a plain one; no power-up far above or below the rest | `node test/balance.mjs n 60 3,4`, `node test/bossclear.mjs 40`, `node test/balance.mjs pow 40 <ids>` |
| **Tells** | every cheat is readable on screen; an attentive player can tell real from fake | `npm run test:ui -- cheat --shots`, and playtests |
| **Bots** | bots play like decent people, not perfect ones (they catch about 80% of cheats now, far above people) | balance probes, playtests |
| **Feel** | key moments have anticipation, impact and sound: swaps, cheats, catches, showdown | look at it, playtests |
| **Less text** | icons and popovers over words; nothing needs reading mid-round | look at it, playtests |
| **Performance** | High stays under 16 ms a frame in software GL; Auto steps down on slow machines | `npm run test:ui -- prefs` |
| **Accessibility** | calm motion, four-colour suits, keyboard for every action, nothing told by colour alone | `npm run test:ui -- prefs`, look at it |
| **Tests** | every new feature gets a scripted moment in test/ui.mjs or a check in test/sim.mjs | `npm test`, `npm run test:ui` |

## Decisions
- Rules stay plain TypeScript: a tick costs microseconds, so WebAssembly would not make the game faster.
- Visual limits are GPU and art tooling, not CPU. So Three.js + GSAP (both free) for looks; WebAssembly only where it does help: Rapier physics.
- Suit roles were dropped for swaps: one swap per street and the cost of giving a card limit the crew instead.
- Poker compare decides the round, not card totals: stealing high cards is no longer always right, and the board helps both sides.
- Keep the 3D scene (a flat 2D option was compared side by side in public/compare.html and not picked).
