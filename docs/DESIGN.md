# Light Fingers (working title): prototype design

Original co-op card heist. One crew, one bankroll, one Croupier. Play chips only, nothing purchasable.

## One round (about 75 s): poker with a crooked dealer
1. **Press** - the crew votes Careful (points x1), Bold (x1.5, a loss costs half the level score and 10% of chips) or All in (x2, a loss costs all of it and 25% of chips). Then the bar (vices).
2. **Reveal** - his row: his hole cards (as many as the crew, 2-4) face up and marked as his, plus 2-4 dead **decoys**. From round 2 some are covered so that only ONE crewmate sees them. Each player holds 2 cards.
3. **Shuffle** - his row turns face down and is shuffled, trackably. Some moves look different to each seat (below). Knowing which spots are his is the point.
4. **Live: three streets** - the 5-card **board** turns 3, then 1, then 1 (16 s, 12 s, 12 s). Each street every player has ONE swap.
5. **Showdown** - crew hand = one played card from each player + board; his = his row's hole cards + anything up his sleeve + board. Best five wins, kickers count, **ties go to the House**.
   Crew wins: points = (hand chips + ranks of the five) x hand mult x press, plus chips by how many hand classes they won by.
6. **Capsule** - everyone pulls a trick card (odds shown, pity for rares).

## Swapping, not stealing
Hold one of his cards to trade your **spare** (the card you are not playing) for it: one for one, so every swap also hands him something.
Heat per swap: 1, +1 for a face card or ace taken, +1 if the suits differ, +1 for a board card. Swapping into a decoy wastes the swap and
gets junk. Board swaps are allowed but slower and he sees them whenever he looks anywhere. Exposure, grace and getting caught are as before.

## He cheats back
Each round he plans cheats (1 at level 1, up to 4; the Shark doubles them) and, from level 3, fake **itches**. Kinds:
**cuff** (a card from his sleeve replaces his weakest), **board** (an unturned board card is switched for one that helps him), **muck** (from round 4: the best crew played card is switched for junk).
Each shows a **tell** for 1.3 s down to 0.7 s. **Catch** (Space) during a real tell undoes it, pays chips, cools heat by 1 and he looks away in embarrassment
(a free swap window). A wrong call (nothing happening, or an itch) costs heat and suspicion. **Watch** (F): while anyone watches his hands he
holds off, but a watcher cannot swap or distract. So a crew has three jobs, distract, swap and watch, and usually not enough hands.
**Missed it**: a cheat nobody caught sets off an alarm (pink flash, sound, a shaking banner) and the changed card, board card or crew card
stays outlined with a "!" for a few seconds; the showdown says how many he got away with. Being fooled should sting, so people watch harder.
Bot evidence (3 bots, 20 runs): never watching or catching halves round wins (52% to 25%); never distracting does too (27%); never swapping wins nothing.

## Crew size
Targets (`TARGETS` 100 195 290 390 495 610) scale by crew size (`TSCALE` 0.8 / 0.85 / 0.85 / 1.3 for 1-4 seats) and by boss (`BOSS_T` 1.05-1.4, so a boss level is the hard one of its pair), cheats by seats/3, and the rigged deal by the share of single
swaps that would win, so more hands do not make it easier. Two-seat crews get two swaps per street (only reachable in sims: bots fill tables to 3).
Skilled 3-bot crews win about 20% of runs, 4-bot crews about 28%; level 1 is a gentle 88-97% round win.

## Run
Six levels of up to three rounds, each with a score to beat (`target()`: scales with crew size). Beating it early skips the rest for extra chips.
Missing it once costs a marker (half the chips, heat +6); missing it again ends the run. Levels 2, 4 and 6 are bosses, drawn at random without
repeats from nine. After each level, a shop: shared chips, four power-ups on each player's own shelf, rerolls, at most six each. Heat halves.
Power-ups (`engine/powers.ts`) are permanent: solo, team (help crewmates) or risky (strong, but hurt crewmates or raise heat). Some are used by
hand: Recycle, Switcheroo, Pickpocket (reach up his sleeve: it is empty unless he palmed a card this round).
Bosses: Veil (covers half, more sleeve), Auditor (newest power-up off, takes a fifth of your score), Hawk (no blind side, sure sooner), Metronome (harder minigames), Magpie
(undoes the latest swap before the last card turns unless distracted), Whisper (marks fade), Juggler (shuffles while you swap, quickly; half the juggles only one of you sees), Collector (one suit nailed), Bouncer (two tricks, no cough), Shark (cheats twice, quicker tells, often ignores watchers; catching him pays half and barely rattles him).
Bot balance (3 bots, 2026-12-02): about 25% run wins with 3 seats, 27% with 4; boss levels cleared 47-60% against 58% for the same levels without a boss.
Catching normally pays chips, cools heat by 1 and makes him look away up to 2.5 s: free swaps, which is why a boss that only cheats more made runs easier.

## Cards and scoring
52-card deck, 2 to Ace. Hands (chips x mult): high 5x1, pair 10x2, two pair 20x2, three 30x3, straight 30x4, flush 35x4, full house 40x4,
four 60x7, straight flush 100x8. Effects on your own (non-board) cards: **Gilded** x1.3, **Echo** counts its rank twice, **Cursed** x0.75 (crew only).
The deal is rigged: he starts ahead, and early on several single swaps would turn it round; late, few or none.

## Secrets: why the crew must talk
- **Covered card**: one seat alone sees it in the reveal.
- **Sleeve**: seats behind his sleeve see only that slots a and b were covered; they may have swapped or not.
- **Palm**: he trades his best card for a very low one. One seat sees it, normally not the owner of that suit; everyone
  else sees an innocent touch. The palmed card goes up his sleeve, still scores for him and cannot be stolen.
- **Glimpse**: a card's corner lifts; one seat sees the rank or the suit. Everyone else sees the same innocent touch.
- **Feint**: looks like a swap, is not. Visible to all.
Sharing: voice, quick calls, and up to 4 marks per player (take, avoid, or a suit). Marks stay on the spot, not the card, and
can only be placed after the shuffle, so whoever knows something must also keep tracking it.

## Distracting is a minigame
Playing a trick starts one: **Needle** (stop it in the zone), **Beat** (tap on time), **Arrows** (press in order), **Pop** (hit the chips).
Every good step pulls his eyes to you and adds attention time by how well you did; a miss costs attention, two in a row end it.
Harder (smaller, faster) and weaker (shorter attention) with each round, with heat, and each time a trick is repeated.
A flop makes him stare at the cards or, from round 4, **lure**: he looks away but is watching (his pupils twitch).

## Getting caught
- Exposure builds while he can see the thief: fully when looking at that seat or the cards, 60% from the corner of his eye,
  not at all when distracted or between looks. Letting go early is free.
- Success: heat +1, that thief's suspicion +1 (draws his gaze). Caught: fine, heat +2, cuffed this round and the next.

## Hidden information
Never sent: seed, face-down identities, what a sleeve hid, who witnessed what, the sleeve card, future gaze. The lure tell is
meant to be seen. Minigame inputs are timed on the client, so a modified client could fake skill; accepted among friends.

## Engine and protocol
Plain TypeScript in `engine/` (little arithmetic, so WASM would only add a build step): fixed 50 ms ticks, seeded, no clock or
I/O, so it runs the same in Node, a browser or a Durable Object. Bots use only `view(seat)`.
JSON over `/ws`. Client: `join{room?,name,token?}` `start` `again` `act{a}` `say{i}`.
Server: `welcome{seat,room,token}` `roster{host,players}` `v{v}` (that seat's View, 10 Hz and on change) `say{seat,i}` `err{code,msg}`.
Rooms: 4 letters, up to 4 humans, bots fill to 3. Disconnect: a bot takes over, the seat is held 120 s for its token.

## Showdown, minigames, lag
The showdown count takes about 8 s: crew cards one by one, hand bonus, multiplier, then the House, then the verdict. Space speeds it x4, a second press skips; once counted Space means ready.
Minigames draw on a felt tray in front of your seat (the 2D fallback keeps the panel).
Lag (test/multi.mjs, 3 tabs, game at 3x): at 150 ms ±50 a catch must be sent with about 345 ms of tell left (908 ms reaction on a 1300 ms tell), against 22 ms at 0 ms.

## Tutorial (Practice)
A solo practice round from the title screen (Practice). You and two quiet bots, level 1, no boss, no bar. The engine (`engine/tutorial.ts`, a Game subclass) holds the clock and his eyes until you have done each step yourself:
1. **his**: bright cards are his; remember his best one (Next).
2. **track**: three slow shuffle moves, two of them with his best card.
3. **find**: tap where it went and mark it. Right or wrong, the answer is shown (Next).
4. **trick**: he stares at you; play a trick to pull his eyes. Retry until it works.
5. **swap**: eyes away and held; hold any of his cards to swap (his best is pointed at).
6. **play**: tap the stolen card in your hand to play it.
7. **catch**: he cheats from his cuff and the tell is held open; press Space (a wrong call only costs a little heat).
8. **watch**: press F; he never cheats while watched (Next).
9. **show**: streets run fast, then the normal showdown count; Ready ends it.
10. **done**: Open a table, or Practice again.
The deal is picked from fixed seeds so that swapping his best card turns a loss into a win. Reaching is blocked until step 5, so you cannot be caught early. Words are one short line per step with a picture; a pointer marks the spot.

## Hold'em rules (new scoring, behind `rules: 'holdem'`, being measured)
Why: "play one card, keep a spare" is not poker and confused players; in Hold'em both hole cards count.
- **Each player is a Hold'em hand**: your 2 cards + the 5 board cards, best five, against his 2 + the board. He holds 2 cards whatever the crew size; his row is those 2 hidden among decoys.
- **Round**: every player who beats him scores that hand's points (chips + ranks, times the hand mult). Nobody beats him: the round is lost. Ties go to him.
- **Crew combo**: all the crew's hole cards together, without the board, make one more hand (best five). It multiplies the winners' points: pair 1.2, two pair 1.5, three 2, straight or flush 3, full house 4, four or straight flush 6. Only boosts a win. Numbers to be tuned by bots; may scale with crew size (4 cards with 2 players, 8 with 4).
- **Swap**: hold one of his cards; you give him the card you chose to give (tap it; default your lower one). One steal helps you, weakens him for everyone, and may make or break the crew combo.
- **Hands are shared** inside the crew (everyone sees teammates' cards) so the combo can be planned. His cards and secrets stay hidden.
- **His cheats**: cuff and board as before. Muck swaps one card in a player's hand, aimed at the hand closest to beating him. The palm is a pure swap: the good card goes up his sleeve and no longer counts (2 against 2).
- **Deal rigging**: no player beats him at the deal; a few single swaps make at least one player beat him (as many as before by tier).
- **Later**: pass a card to a teammate (costs a swap, no heat).
- **Measured (bots, 2026-12-03)**: as first built, 3 bots won 75% of runs (old rules 25%): any of three hands can get past him, and winners' points add up. Rounds stay won about 70-77% per level (old 44-56%); the level targets carry the difficulty instead. Rig share (0.2-1x) barely moved round wins, so it stays 1.
  Targets x2.2 (x2.64 with 4 players): 3 bots 27%, 4 bots 35% of runs. Boss levels cleared 61-78% vs 75% plain: Whisper and Juggler only match a plain level and Collector is easier, so they need Hold'em tuning.
  Switch: per table, the host's Rules button in the lobby (Hold'em by default, Classic = old rules; saved per browser as `lf-rules`, sent with `start`). Engine: `new Game(seed, n, rules)`; tests: `LF_RULES=holdem` for sim, balance and bossclear, `LF_TUNE=t,rig` to sweep.
- **On screen**: both your cards stand up; the gold dashed one is what he gets if you swap (lower by default, tap the other to change; sent with the reach). Every seat panel shows its live hand name. A star badge under him shows the crew combo and its multiplier, and pops when it improves.
  Showdown count: his hand first (it sets the bar), then each player's cards, bonus and mult, landing as +points or crossed out "beaten"; then the combo stamps x mult in the middle; then the verdict. The totals row shows one glyph per hand (greyed if beaten) and the combo.

## Settings and performance
A settings button (top right) holds Picture (Auto, High, Medium, Low), Motion (System, Calm, Full) and Suits (2 or 4 colours), saved per browser.
Quality levels: 0 full, 1 no bloom, 2 no shadows, 3 also 60% resolution; Auto starts at 0 and steps down when frames run slow.
Frame cost in software GL (a stand-in for a weak GPU): High 9-17 ms, Medium and Low 4-12 ms; bloom is the big cost. On the RTX 2070 (default for tests) every level is about 3 ms. Tests use the GPU by default; `LF_GL=cpu` measures the weak-GPU case.
Calm motion switches off shake, sway, bursts and CSS animation, except a plain fade for the Missed it banner.

## Tests
- `npm test`: test/sim.mjs (bot runs, scoring, hidden information, catching, chaos fuzz) and test/net.mjs (server and protocol).
- `npm run test:ui -- [cheat|prefs|runs N] [--shots]`: the real page in headless Chrome with the server in-process at 1-8x speed; scripted moments (each cheat kind, catch, wrong call, settings) and full bot-played runs.
- `node test/multi.mjs [players] [--lag ms] [--jitter ms]`: several tabs at one table, bots driving each tab, server-side lag (8-10 min).
- Balance (bots only): `node test/balance.mjs n 60 3,4`, `node test/balance.mjs pow 40 <ids>`, `node test/bossclear.mjs 40`.
- `npm run demo:record` re-records the round used by public/compare.html.
