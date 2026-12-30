# Solver engine

- Source of truth: `lib/solver/engine/solver-engine.js` (plain JS, no dependencies).
- Shipped worker: `public/solver/solver.worker.js`, GENERATED. After editing the engine run `npm run build:solver-worker`; a test fails if the file is stale.
- Heads-up hold'em, river and turn only. Vector-form discounted CFR over exact combos.
- Memory cap: `DEFAULT_MEM_LIMIT` (150 MB) in the engine. This is a STARTING POINT. It must be tuned by timing real spots on the oldest supported iPhone inside the Capacitor WebView. The old desktop value was 1.6 GB.
- Measured on a desktop (not a phone): river spots take about 1-2 ms per iteration; turn spots 37-580 ms per iteration depending on bet sizes and range width. Launch river-only until turn is timed on a phone.
- Not yet compared against PioSolver or GTO Wizard. Do that before charging for solver features.
- Backgrounding: send `{t:'stop'}` when the app is hidden; do not assume the worker keeps running.
