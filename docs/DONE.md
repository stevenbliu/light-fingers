# Done

One line per finished item, newest first. Details are in docs/DESIGN.md and the code.

- 2026-12-03 · Hold'em on screen (default rules, Classic in the lobby): pick the card to give, hand names, combo badge, per-player showdown count (`test:ui -- holdem`)
- 2026-12-03 · Hold'em scoring in the engine and bots (behind a switch): own 2 + board vs his 2 + board, crew combo, give-card swaps; tuned to 27% (3 bots) / 35% (4 bots) runs
- 2026-12-03 · Headless tests on the GPU: full UI suite 5.4 min
- 2026-12-02 · B7 minigames on a felt tray in the 3D scene (`test:ui -- minigame`)
- 2026-12-02 · B2 real palm: hand flattens, card slides into the cuff, a low card dropped in its place (`test:ui -- palm`)
- 2026-12-02 · D2 vice scenes replay when they take effect, seen by every page (`test:ui -- vices`)
- 2026-12-02 · B3 showdown counts card by card; Space speeds it x4, again skips (`test:ui -- showdown`)
- 2026-12-02 · C3 multi-tab test with lag (`node test/multi.mjs --lag 150`): 3 tabs pass at 150 ms; catch needs ~345 ms of tell left
- 2026-12-02 · C2 Cloudflare adapter (cloudflare/, not deployed): Worker + one Durable Object per table, 50 ms tick only while playing; `npm run test:cf` runs the net checks against a faked DO runtime
- 2026-12-02 · B8 settings: Picture (Auto/High/Medium/Low), Motion (System/Calm/Full), 2 or 4 colour suits; the Missed it banner now shows with reduced motion
- 2026-12-02 · E14 renderer comparison (public/compare.html): flat 2D option next to the 3D scene; kept 3D
- 2026-12-02 · E7 boss tuning by real boss-level clears; Shark, Auditor, Juggler reworked; per-boss targets
- 2026-12-02 · E10 balance pass: crew-size scaling, deal rigging, power prices, targets (3 bots 25%, 4 bots 27%)
- 2026-12-02 · E13 headless UI test (`npm run test:ui`): real page in headless Chrome, scripted moments, full bot runs
- 2026-12-02 · E11 tell polish: shared lift, then cuff dip and slide for a real cheat, nose for an itch
- 2026-12-02 · E9 missed-cheat alert: flash, sound, banner, flagged card, count at showdown
- E8 text-light UI: icon HUD, popovers, first-time hints, picture help book
- E6 scene for the poker round: 3D board, his-hand highlight, tells as hand moves, watch pose
- E5 client for the poker round: board, play toggle, Watch and Catch
- E4 he cheats back: cuff, board and muck cheats with tells, fake itches, Watch and Catch
- E3 fair scoring: best five of hole and board, poker compare, points for the level target
- E2 swap, not steal: 1-for-1 trades, heat by value and suit
- E1 round as poker: his cards among decoys, shuffle, board 3/1/1, crew hand
- D1 vices: bar phase, buzz meter, buff and catch per vice
- B6 trick set pieces: 14 tricks each with their own scene event, 3D capsule machine
- B5 particles and post (first pass): smoke, dust, light beam, bloom, automatic step-down
- B1 renderer swap to Three.js: 3D table, bending cards, lit felt, shadows
- A1-A4 first rules, minigames, client, levels, shop, power-ups, bosses
