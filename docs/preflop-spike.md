# Heads-up preflop spike (experimental, not wired into the app)

Goal: find out whether we can generate our own preflop ranges, since we have no PioSolver or
GTO Wizard to take ranges from. Nothing in the app imports this.

## What exists
- `scripts/build-preflop-equity.ts` writes `lib/solver/preflop/equity169.json`: all-in equity of every
  hand class against every other (169x169), Monte Carlo, 20,000 samples per pair using the Hold'em
  engine's evaluator. Spot-checked: AA v KK 82.2%, AKs v QQ 45.9%, 72o v AA 11.8%. Std error about 0.4%.
- `lib/solver/preflop/hu-preflop.ts`: zero-sum vector CFR+ over the 169 classes for heads-up (small
  blind vs big blind), 100 bb: SB fold/limp/raise to 2.5/all-in; BB fold/call/3-bet to 9/all-in;
  4-bet to 22; 5-bet all-in. Exact combo counts for card removal.
- Tests: 13, including zero-sum, near-zero exploitability of the model, aces never fold, and a
  10 bb push/fold check.

## The big simplification
When both players see a flop, the pot is split by all-in equity plus a flat bonus to the player in
position (the small blind, heads-up). No hand-type realization (suited and connected hands play better
than their equity says; weak offsuit hands play worse). Real solvers solve the flop, turn and river.

## What it showed (100 bb, 1,000+ iterations)
Within its own model it converges (0.0004 big blinds per hand from perfect). The ranges have a sensible
shape: premium and strong hands raise, 3-bets include pairs, strong aces and some suited aces, only
weak offsuit hands fold. BUT the frequencies swing with the one guessed number:

| Position bonus | SB folds | SB raises | BB folds vs 2.5x | BB 3-bets |
|---|---|---|---|---|
| 0.00 | 26% | 45% | 1% | 16% |
| 0.03 | 18% | 58% | 11% | 16% |
| 0.06 | 9% | 72% | 18% | 14% |
| 0.10 | 0% | 80% | 26% | 5% |

There is no ground truth here to pick the right bonus. So these are NOT trustworthy GTO ranges.

## Honest conclusion
- Fine for a rough, clearly-labelled "Trackdown simplified" preflop, or as a teaching toy.
- Not good enough to call "solver-accurate" ranges for river drills.
- To get real ranges we would need to solve the flop and turn too (heavy, probably server-side and
  using abstraction), or to get a licensed/trusted source or a reference solver to calibrate against.
- Next experiment if we continue: add hand-type realization factors, then calibrate against a few
  published heads-up results, then carry ranges through the flop and turn with our own engine.
- Heads-up only. Real games are 6-9 handed; multiway preflop is a different, bigger problem.
