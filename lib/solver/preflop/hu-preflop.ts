/**
 * EXPERIMENTAL heads-up preflop solver on the 169 hand classes. Not wired into the app.
 *
 * Simplification (read before trusting any output): when both players see a flop, the pot is
 * split by all-in preflop EQUITY, with a flat bonus `positionBonus` (share of the pot) to the
 * player who is in position after the flop (the small blind, heads-up). There are no hand-type
 * realization factors, so suited and connected hands are undervalued and weak offsuit hands
 * overvalued compared with a full solve. All-in showdowns use plain equity.
 *
 * Zero-sum vector CFR+; hand-vs-hand compatibility uses exact combo counts (card removal).
 */
import equityData from "@/lib/solver/preflop/equity169.json";
import { CELLS, GRID, cellCombos, cellName, comboCards, comboCell } from "@/lib/solver/spot";

export const EQUITY: number[][] = equityData.eq;

let compat: Float64Array | null = null;
/** compat[i*169+j] = number of (combo of class i, combo of class j) pairs that share no card. */
export function compatCounts(): Float64Array {
  if (compat) return compat;
  const out = new Float64Array(CELLS * CELLS);
  const cards: [number, number][] = [], cell: number[] = [];
  for (let c = 0; c < 1326; c++) { cards.push(comboCards(c)); cell.push(comboCell(c)); }
  for (let a = 0; a < 1326; a++) for (let b = 0; b < 1326; b++) {
    const x = cards[a], y = cards[b];
    if (x[0] !== y[0] && x[0] !== y[1] && x[1] !== y[0] && x[1] !== y[1]) out[cell[a] * CELLS + cell[b]]++;
  }
  return (compat = out);
}

export interface PreflopConfig {
  stack: number; // effective, in big blinds
  ladder: number[]; // raise-to totals in order: open, 3-bet, 4-bet ... (all-in is added separately)
  allIn: boolean;
  limp: boolean; // small blind may complete
  isoSize: number; // big blind raise-to after a limp
  positionBonus: number; // share of the pot moved to the small blind when a flop is seen
}
export const DEFAULT_CONFIG: PreflopConfig = { stack: 100, ladder: [2.5, 9, 22], allIn: true, limp: true, isoSize: 4, positionBonus: 0.03 };

interface Act { k: "fold" | "call" | "check" | "limp" | "raise" | "allin"; to: number }
interface PNode { t: "p"; p: 0 | 1; acts: Act[]; kids: Node[]; R: Float64Array; S: Float64Array; label: string }
interface TNode { t: "f" | "s"; folder?: 0 | 1; inv: [number, number] }
type Node = PNode | TNode;

function build(c: PreflopConfig): PNode {
  const mk = (p: 0 | 1, acts: Act[], kids: Node[], label: string): PNode => ({ t: "p", p, acts, kids, R: new Float64Array(acts.length * CELLS), S: new Float64Array(acts.length * CELLS), label });
  const raisesAfter = (inv: [number, number], p: 0 | 1, level: number, label: string): PNode => {
    // player p faces a raise to inv[1-p]
    const o = (1 - p) as 0 | 1, to = inv[o];
    const acts: Act[] = [{ k: "fold", to: inv[p] }, { k: "call", to: to }], kids: Node[] = [{ t: "f", folder: p, inv: [...inv] as [number, number] }, { t: "s", inv: [to, to] }];
    if (to < c.stack) {
      const nexts = c.ladder.slice(level).filter((x) => x > to && x < c.stack);
      if (nexts.length) {
        const x = nexts[0], ni: [number, number] = [...inv] as [number, number]; ni[p] = x;
        acts.push({ k: "raise", to: x }); kids.push(raisesAfter(ni, o, c.ladder.indexOf(x) + 1, `${label}>${x}`));
      }
      if (c.allIn) {
        const ni: [number, number] = [...inv] as [number, number]; ni[p] = c.stack;
        acts.push({ k: "allin", to: c.stack });
        kids.push({ t: "p", p: o, label: `${label}>allin`, acts: [{ k: "fold", to: ni[o] }, { k: "call", to: c.stack }], kids: [{ t: "f", folder: o, inv: [...ni] as [number, number] }, { t: "s", inv: [c.stack, c.stack] }], R: new Float64Array(2 * CELLS), S: new Float64Array(2 * CELLS) });
      }
    }
    return mk(p, acts, kids, label);
  };
  const acts: Act[] = [{ k: "fold", to: 0.5 }], kids: Node[] = [{ t: "f", folder: 0, inv: [0.5, 1] }];
  if (c.limp) {
    acts.push({ k: "limp", to: 1 });
    const iso: [number, number] = [1, c.isoSize];
    kids.push(mk(1, [{ k: "check", to: 1 }, { k: "raise", to: c.isoSize }], [{ t: "s", inv: [1, 1] }, mk(0, [{ k: "fold", to: 1 }, { k: "call", to: c.isoSize }], [{ t: "f", folder: 0, inv: iso }, { t: "s", inv: [c.isoSize, c.isoSize] }], "limp>iso")], "limp"));
  }
  c.ladder.slice(0, 1).forEach((x) => { if (x < c.stack) { acts.push({ k: "raise", to: x }); kids.push(raisesAfter([x, 1], 1, 1, `${x}`)); } });
  if (c.allIn) { acts.push({ k: "allin", to: c.stack }); kids.push(raisesAfter([c.stack, 1], 1, c.ladder.length, "allin")); }
  return mk(0, acts, kids, "root");
}

export interface PreflopSolution {
  config: PreflopConfig;
  iterations: number;
  /** distance from perfect play in big blinds per hand, for this simplified game */
  exploitability: number;
  value: [number, number];
  /** per action at the node reached by `path`: probability per hand class (169) */
  strategy(path: number[]): { label: string; player: 0 | 1; acts: Act[]; probs: Float64Array[]; reach: Float64Array } | null;
  /** share of all combos that take each action at the node (reach-weighted) */
  frequencies(path: number[]): { act: Act; freq: number }[] | null;
}

export function solvePreflop(cfg: Partial<PreflopConfig> = {}, iterations = 3000): PreflopSolution {
  const c = { ...DEFAULT_CONFIG, ...cfg }, root = build(c), N = compatCounts();
  const bonus = c.positionBonus;
  const net = (t: TNode, p: 0 | 1, i: number, j: number): number => {
    if (t.t === "f") return t.folder === p ? -t.inv[p] : t.inv[1 - p];
    const x = t.inv[0], pot = 2 * x, allin = x >= c.stack - 1e-9;
    const eSB = p === 0 ? EQUITY[i][j] : EQUITY[j][i];
    const share = Math.min(1, Math.max(0, eSB + (allin ? 0 : bonus)));
    return (p === 0 ? share : 1 - share) * pot - x;
  };
  // Payoff tables per terminal and player: M[i*169+j] = compatible combos * net chips, i = this player's class
  const tables = new Map<TNode, [Float64Array, Float64Array]>();
  const table = (t: TNode, p: 0 | 1): Float64Array => {
    let pair = tables.get(t);
    if (!pair) { pair = [new Float64Array(CELLS * CELLS), new Float64Array(CELLS * CELLS)]; tables.set(t, pair); }
    const m = pair[p];
    if (!m[0] && !m[1] && !m[CELLS * CELLS - 1] && !(m as any).ready) {
      for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) m[i * CELLS + j] = N[i * CELLS + j] * net(t, p, i, j);
      (m as any).ready = true;
    }
    return m;
  };
  const termVal = (t: TNode, p: 0 | 1, opp: Float64Array, out: Float64Array) => {
    const m = table(t, p);
    for (let i = 0; i < CELLS; i++) { let v = 0; const o = i * CELLS; for (let j = 0; j < CELLS; j++) v += opp[j] * m[o + j]; out[i] = v; }
  };
  const strat = (n: PNode, avg: boolean): Float64Array[] => {
    const A = n.acts.length, src = avg ? n.S : n.R, out = Array.from({ length: A }, () => new Float64Array(CELLS));
    for (let h = 0; h < CELLS; h++) {
      let tot = 0; for (let a = 0; a < A; a++) tot += src[a * CELLS + h];
      for (let a = 0; a < A; a++) out[a][h] = tot > 1e-12 ? src[a * CELLS + h] / tot : 1 / A;
    }
    return out;
  };
  // mode 0 train, 1 average strategies, 2 best response for p
  const walk = (n: Node, p: 0 | 1, self: Float64Array, opp: Float64Array, t: number, mode: number): Float64Array => {
    const out = new Float64Array(CELLS);
    if (n.t !== "p") { termVal(n, p, opp, out); return out; }
    const A = n.acts.length;
    if (n.p === p) {
      const sig = mode === 2 ? null : strat(n, mode === 1), vals: Float64Array[] = [];
      for (let a = 0; a < A; a++) {
        let s2 = self;
        if (sig) { s2 = new Float64Array(CELLS); for (let h = 0; h < CELLS; h++) s2[h] = self[h] * sig[a][h]; }
        vals.push(walk(n.kids[a], p, s2, opp, t, mode));
      }
      if (mode === 2) { for (let h = 0; h < CELLS; h++) { let m = -Infinity; for (let a = 0; a < A; a++) m = Math.max(m, vals[a][h]); out[h] = m; } return out; }
      for (let a = 0; a < A; a++) for (let h = 0; h < CELLS; h++) out[h] += sig![a][h] * vals[a][h];
      if (mode === 0) for (let a = 0; a < A; a++) for (let h = 0; h < CELLS; h++) { const r = n.R[a * CELLS + h] + vals[a][h] - out[h]; n.R[a * CELLS + h] = r > 0 ? r : 0; n.S[a * CELLS + h] += t * self[h] * sig![a][h]; }
      return out;
    }
    const sig = strat(n, mode !== 0);
    for (let a = 0; a < A; a++) {
      const o2 = new Float64Array(CELLS); for (let h = 0; h < CELLS; h++) o2[h] = opp[h] * sig[a][h];
      const v = walk(n.kids[a], p, self, o2, t, mode);
      for (let h = 0; h < CELLS; h++) out[h] += v[h];
    }
    return out;
  };
  const ones = () => new Float64Array(CELLS).fill(1);
  for (let it = 1; it <= iterations; it++) for (const p of [0, 1] as const) walk(root, p, ones(), ones(), it, 0);
  let Z = 0; for (let k = 0; k < N.length; k++) Z += N[k];
  const sum = (v: Float64Array) => v.reduce((a, b) => a + b, 0);
  const val = [0, 1].map((p) => sum(walk(root, p as 0 | 1, ones(), ones(), 0, 1)) / Z) as [number, number];
  const br = [0, 1].map((p) => sum(walk(root, p as 0 | 1, ones(), ones(), 0, 2)) / Z);

  const descend = (path: number[]) => {
    let n: Node = root; const reach = [ones(), ones()];
    for (const a of path) {
      if (n.t !== "p" || a >= n.acts.length) return null;
      const s = strat(n, true); for (let h = 0; h < CELLS; h++) reach[n.p][h] *= s[a][h];
      n = n.kids[a];
    }
    return n.t === "p" ? { n, reach } : null;
  };
  return {
    config: c, iterations, exploitability: (br[0] + br[1]) / 2, value: val,
    strategy(path) { const d = descend(path); if (!d) return null; return { label: d.n.label, player: d.n.p, acts: d.n.acts, probs: strat(d.n, true), reach: d.reach[d.n.p] }; },
    frequencies(path) {
      const s = this.strategy(path); if (!s) return null;
      let T = 0; const f = s.acts.map(() => 0);
      for (let h = 0; h < CELLS; h++) { const w = cellCombos(Math.floor(h / GRID), h % GRID) * s.reach[h]; T += w; s.acts.forEach((_, a) => (f[a] += w * s.probs[a][h])); }
      return s.acts.map((act, a) => ({ act, freq: T > 0 ? f[a] / T : 0 }));
    },
  };
}

/** Text range of the hands that take an action at least `min` of the time (default 50%). */
export function handsDoing(sol: PreflopSolution, path: number[], actIndex: number, min = 0.5): string[] {
  const s = sol.strategy(path); if (!s) return [];
  const out: string[] = [];
  for (let h = 0; h < CELLS; h++) if (s.reach[h] > 1e-6 && s.probs[actIndex][h] >= min) out.push(cellName(Math.floor(h / GRID), h % GRID));
  return out;
}
