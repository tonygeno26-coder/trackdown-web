# Solver engine

- Source of truth: `lib/solver/engine/solver-engine.js` (plain JS, no dependencies).
- Shipped worker: `public/solver/solver.worker.js`, GENERATED. After editing the engine run `npm run build:solver-worker`; a test fails if the file is stale.
- Heads-up hold'em, river and turn only. Vector-form discounted CFR over exact combos.
- Memory cap: `DEFAULT_MEM_LIMIT` (150 MB) in the engine. This is a STARTING POINT. It must be tuned by timing real spots on the oldest supported iPhone inside the Capacitor WebView. The old desktop value was 1.6 GB.
- Measured on a desktop (not a phone): river spots take about 1-2 ms per iteration; turn spots 37-580 ms per iteration depending on bet sizes and range width. Launch river-only until turn is timed on a phone.
- Not yet compared against PioSolver or GTO Wizard. Do that before charging for solver features.
- Backgrounding: send `{t:'stop'}` when the app is hidden; do not assume the worker keeps running.

## Screens and Academy (river only)
- `components/train/solver/SolverAcademyScreen.tsx` is the Train menu target. Home = level/XP, streak, skill
  bars, badges, "Daily drill", and "Open the solver".
- `SolverTrainerScreen.tsx` is Explore: setup (board picker, pot, stacks, bet sizes, ranges), range editor
  (presets, paint weights, paste/copy text), and results (status, distance from perfect play, EVs, action
  drill-down, 13x13 strategy grid, hand detail). "Solved" is shown only when the worker reports `why: target`.
- `SolverDrillScreen.tsx` grades each answer by EV given up versus the solver's mix
  (bands in `lib/solver/progress.ts`: under 0.05 bb approved, under 0.3 close, else costly).
- Progress is derived from the answer list (`lib/solver/progress.ts`); level, streak, mastery and badges are
  never stored. Answers are saved on the phone only (localStorage). Syncing to Supabase needs the
  `solver_progress` table, which exists only as an unapplied draft migration.
- Range text format: `lib/solver/range-text.ts` (`66+,A8s+,KQo,KK:0.5`, Pio `[50]QQ,JJ[/50]`). No exact suits.

## Drill library
`lib/solver/drills/spots.json` is generated offline: `npm run build:solver-drills` (6 river boards solved to
0.02% of pot, sample ranges, one 50%/125%/all-in tree). Regenerating changes spot ids.

## Known limits
- Default ranges are rough estimates ("top 58% / top 41%"), not solved ranges. The UI says so.
- River only. Turn needs timing on a real phone first.
- Compared with postflop-solver (open source, AGPL, used only as a local reference, none of its code is here)
  on 3 boards with a simplified tree: EVs agree to about 0.001 bb. Not compared with PioSolver/GTO Wizard.
- Old mock files in `components/train/premium/` (SolverProScreen etc.) are unused and can be deleted.
