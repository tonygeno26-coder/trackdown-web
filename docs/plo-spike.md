# PLO solver spike (experimental, not wired into the app)

Status: a river-only, heads-up Pot-Limit Omaha engine in `lib/solver/plo/plo-engine.js`, with tests.
Nothing in the app imports it. No UI, no worker, no drills.

## What it is
Vector-form CFR+ over 4-card hands. Showdown uses exactly 2 hole + 3 board cards. Card removal
(opponent hands that share a card) uses inclusion-exclusion over each hero hand's cards (1 total,
4 singles, 6 pairs, 4 triples, plus the identical-hand term), so a showdown is O(n log n), not O(n^2).

## Verified
- Fast showdown/fold values and exploitability equal a slow brute-force version to 6 decimals, on
  dry, paired and four-flush boards, with overlapping and identical hands in both ranges.
- Game value is zero-sum (to 1e-9) before and after training.
- The 5-card evaluator agrees with the Hold'em engine's 7-card evaluator on 1,500 random showdowns.
- The Omaha rule is tested: one heart does not make a flush; the board cannot be played.
NOT verified: against PioSolver/GTO+ PLO output. Do that before any user sees a number.

## Measured (desktop Node 22, NOT a phone; river, 2 bet sizes + 1 raise + all-in, 16 nodes)
| Hands per player | Tree memory | Per iteration | Time to reach 0.1% of pot (650 iters) |
|---|---|---|---|
| ~3,600 (2% of hands) | 1 MB | 20 ms | ~13 s |
| ~18,000 (10%) | 6 MB | 94 ms | ~1 min |
| ~54,000 (30%) | 19 MB | 284 ms | ~3 min |
| 178,365 (every hand) | 63 MB | 940 ms | ~10 min |

Cost is linear in hand count, about 5 microseconds per hand per iteration. The iterations needed
(about 650 for 0.1% of pot) did not depend on range size in these runs. These test ranges are random
subsets, not realistic ranges, so treat the numbers as an order of magnitude.

## What this says about the product
- A river solve with a narrowed range (a few thousand hands) is plausible on a phone. Full-range river
  is a server job (minutes of CPU per solve), or a precomputed library.
- Flop and turn are far bigger: the tree gets a card-dealing level (46 or 47 branches per street), so
  memory and time grow by roughly that factor per street. Not a phone feature without abstraction.
- Real PLO ranges are not "top X% of 169 hands": there is no 13x13 grid. The range editor needs a new
  design (filters by structure such as pairs, suited aces, rundowns, or board-relative buckets).
- Drills will need a pre-solved library like Hold'em, generated on a server or desktop.

## Not built yet
Worker wrapper, memory cap tuning on a real phone, a `view(path)` for the UI, range editor, hand
display for 4 cards, any Academy content, any pricing or entitlement work (PLO belongs to the higher
tier, which does not exist yet; do not create it until the first higher-tier feature ships).
