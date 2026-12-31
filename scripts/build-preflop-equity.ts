/**
 * Offline: 169x169 preflop all-in equity by Monte Carlo, using the Hold'em engine's evaluator.
 * Writes lib/solver/preflop/equity169.json. Run: npx tsx scripts/build-preflop-equity.ts [samplesPerPair]
 * Equity of hand class i against class j, averaged over suit combinations and random boards.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { CELLS, comboCards, comboCell } from "../lib/solver/spot";

const require = createRequire(import.meta.url);
const eval7 = (require("../lib/solver/engine/solver-engine.js") as () => any)().eval7 as (c: number[]) => number;
const K = Number(process.argv[2] ?? 20000);

let seed = 20261231;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

const byCell: number[][] = Array.from({ length: CELLS }, () => []);
for (let c = 0; c < 1326; c++) byCell[comboCell(c)].push(c);
const cardsOf = byCell.map((l) => l.map((c) => comboCards(c)));

const eq: number[][] = Array.from({ length: CELLS }, () => new Array(CELLS).fill(0.5));
const cards = new Array<number>(7);
const t0 = Date.now();
for (let i = 0; i < CELLS; i++) {
  for (let j = i; j < CELLS; j++) {
    let wins = 0, n = 0;
    const A = cardsOf[i], B = cardsOf[j];
    // some class pairs have no compatible combos only if both are the same single-suit-free class (never here)
    for (let s = 0; s < K; s++) {
      const a = A[Math.floor(rnd() * A.length)], b = B[Math.floor(rnd() * B.length)];
      if (a[0] === b[0] || a[0] === b[1] || a[1] === b[0] || a[1] === b[1]) { s--; if (n > 50 * K) break; n++; continue; }
      const dead = new Set([a[0], a[1], b[0], b[1]]);
      // 5 distinct board cards
      const board: number[] = [];
      while (board.length < 5) { const c = Math.floor(rnd() * 52); if (!dead.has(c)) { dead.add(c); board.push(c); } }
      cards[0] = a[0]; cards[1] = a[1]; for (let k = 0; k < 5; k++) cards[2 + k] = board[k];
      const ra = eval7(cards);
      cards[0] = b[0]; cards[1] = b[1];
      const rb = eval7(cards);
      wins += ra > rb ? 1 : ra === rb ? 0.5 : 0;
    }
    const e = wins / K;
    eq[i][j] = e; eq[j][i] = 1 - e;
  }
  if (i % 20 === 0) console.error(`row ${i}/169  ${Math.round((Date.now() - t0) / 1000)}s`);
}
const round = (x: number) => Math.round(x * 10000) / 10000;
writeFileSync(new URL("../lib/solver/preflop/equity169.json", import.meta.url), JSON.stringify({ samplesPerPair: K, note: "Monte Carlo, std error about 0.4% per entry at 20000 samples", eq: eq.map((r) => r.map(round)) }));
console.log("done", Math.round((Date.now() - t0) / 1000), "s");
