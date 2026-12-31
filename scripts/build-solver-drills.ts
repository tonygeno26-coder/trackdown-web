/**
 * Offline generator for the Academy drill library. Solves a few river boards with the
 * shipped engine and writes lib/solver/drills/spots.json. Run: npm run build:solver-drills
 * Output is committed; the app never solves drills at runtime.
 */
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { boardFromText, buildConfig, cardText, comboCards, defaultSetup } from "../lib/solver/spot";

const require = createRequire(import.meta.url);
const makeEngine = require("../lib/solver/engine/solver-engine.js") as () => any;

const BOARDS = [
  ["Qh", "8d", "5c", "2s", "7c"],
  ["Kd", "9s", "4h", "9c", "2d"],
  ["9h", "8h", "6d", "5c", "Th"],
  ["Ah", "7s", "3d", "Jc", "2h"],
  ["Js", "Td", "4c", "6h", "Ks"],
  ["5s", "5d", "Kh", "8c", "3s"],
];
const PER_NODE = 6;
const TARGET = 0.02; // distance from perfect play, in % of pot

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;

type Skill = "value-bet" | "bluff" | "pot-control" | "bluff-catch" | "disciplined-fold";

function skillFor(root: boolean, dominant: string, eq: number): Skill {
  if (root) return dominant === "check" ? "pot-control" : eq >= 0.5 ? "value-bet" : "bluff";
  return dominant === "fold" ? "disciplined-fold" : "bluff-catch";
}

const spots: any[] = [];
const report: string[] = [];
BOARDS.forEach((board, bi) => {
  const E = makeEngine();
  const setup = defaultSetup(board);
  const cfg = buildConfig(setup);
  E.start(cfg);
  let q: any = null;
  for (let i = 1; i <= 8000; i++) {
    E.iterate();
    if (i % 50 === 0) { q = E.quality(); if (q.expl < TARGET) break; }
  }
  q = E.quality();
  report.push(`${board.join(" ")}: ${q.iter} iters, ${q.expl.toFixed(3)}% of pot`);
  if (q.expl > TARGET * 1.5) throw new Error(`board ${board.join(" ")} not converged: ${q.expl}`);

  const rand = rng(1000 + bi);
  const nodes: { path: number[]; root: boolean }[] = [{ path: [], root: true }];
  const rootView = E.view([]);
  rootView.acts.forEach((a: any, k: number) => { if (a.k === "bet") nodes.push({ path: [k], root: false }); });

  for (const node of nodes) {
    const v = E.view(node.path);
    if (v.kind !== "p") continue;
    const side = v.side[v.p];
    const acts = v.acts.map((a: any) => ({ k: a.k, l: a.l, pc: a.pc ?? null }));
    const cand: any[] = [];
    for (let h = 0; h < side.id.length; h++) {
      if (!(side.wt[h] > 0.9)) continue; // clearly in range at this node
      const mix = acts.map((_: any, a: number) => side.strat[a][h]);
      const aev = acts.map((_: any, a: number) => side.aev[a][h]);
      if (![...mix, ...aev, side.eq[h]].every(Number.isFinite)) continue;
      cand.push({ h, mix, aev });
    }
    // Pick a spread: clear decisions, plus a couple of mixed ones
    const pick: any[] = [];
    const clear = cand.filter((c) => Math.max(...c.mix) >= 0.85);
    const mixed = cand.filter((c) => Math.max(...c.mix) < 0.85 && Math.max(...c.mix) >= 0.4);
    const take = (arr: any[], n: number) => { for (let i = 0; i < n && arr.length; i++) pick.push(arr.splice(Math.floor(rand() * arr.length), 1)[0]); };
    const betShare = (c: any) => c.mix.reduce((t: number, m: number, i: number) => t + (acts[i].k === "bet" || acts[i].k === "raise" ? m : 0), 0);
    if (node.root) {
      // OOP mostly checks, so reserve slots for hands that lean toward betting (value and bluffs)
      const bettors = cand.filter((c) => betShare(c) >= 0.5);
      take(bettors, 4);
      take(clear.filter((c) => betShare(c) < 0.5), PER_NODE - pick.length);
    } else {
      take(clear, PER_NODE - 2);
      take(mixed, 2);
      take(clear, PER_NODE - pick.length);
    }
    for (const c of pick) {
      const [hi, lo] = comboCards(side.id[c.h]);
      const dom = acts[c.mix.indexOf(Math.max(...c.mix))].k;
      const facing = node.root ? null : { label: rootView.acts[node.path[0]].l, pc: rootView.acts[node.path[0]].pc ?? null };
      spots.push({
        id: `b${bi}-${node.path.join("_") || "root"}-${hi}-${lo}`,
        board,
        pot: v.pot,
        stack: cfg.stack,
        hero: v.p === 0 ? "oop" : "ip",
        hand: [cardText(hi), cardText(lo)],
        facing,
        acts,
        mix: c.mix.map(r3),
        aev: c.aev.map(r3),
        eq: r3(side.eq[c.h]),
        skill: skillFor(node.root, dom, side.eq[c.h]),
      });
    }
  }
});

writeFileSync(new URL("../lib/solver/drills/spots.json", import.meta.url), JSON.stringify({ version: 1, note: "Solved offline with ranges that are rough estimates; heads-up river only.", spots }));
console.log(report.join("\n"));
console.log(`${spots.length} spots`);
