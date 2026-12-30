/**
 * Pure helpers for the solver screens: cards, the 169-hand grid, ranges, and turning
 * a solver node view into per-hand-cell strategy mixes. No React, no worker.
 *
 * Engine conventions (see lib/solver/engine/solver-engine.js):
 *  - card id = rank * 4 + suit, rank 0..12 = 2..A, suit 0..3 = c d h s
 *  - combo id = high * (high - 1) / 2 + low, where high > low are card ids
 */

export const RANKS = "AKQJT98765432"; // grid order, ace first
const ENGINE_RANKS = "23456789TJQKA";
export const SUIT_CHARS = ["c", "d", "h", "s"] as const;
export const SUIT_SYMBOLS = ["♣", "♦", "♥", "♠"] as const;

export type CardId = number;

export function cardId(rankChar: string, suitChar: string): CardId {
  return ENGINE_RANKS.indexOf(rankChar) * 4 + SUIT_CHARS.indexOf(suitChar as (typeof SUIT_CHARS)[number]);
}
export function cardRankChar(id: CardId): string {
  return ENGINE_RANKS[id >> 2];
}
export function cardSuit(id: CardId): number {
  return id & 3;
}
export function isRedCard(id: CardId): boolean {
  const s = cardSuit(id);
  return s === 1 || s === 2;
}
export function cardText(id: CardId): string {
  return cardRankChar(id) + SUIT_CHARS[cardSuit(id)];
}
export function cardLabel(id: CardId): string {
  const r = cardRankChar(id);
  return `${r === "T" ? "10" : r}${SUIT_SYMBOLS[cardSuit(id)]}`;
}

// ---------------------------------------------------------------- 169-hand grid

export const GRID = 13;
export const CELLS = GRID * GRID;
export type CellKind = "pair" | "suited" | "offsuit";

/** Row i, column j. i === j pair; j > i suited (upper right); j < i offsuit. */
export function cellName(i: number, j: number): string {
  const a = RANKS[i];
  const b = RANKS[j];
  if (i === j) return a + b;
  return j > i ? `${a}${b}s` : `${b}${a}o`;
}
export function cellKind(i: number, j: number): CellKind {
  return i === j ? "pair" : j > i ? "suited" : "offsuit";
}
export function cellCombos(i: number, j: number): number {
  return i === j ? 6 : j > i ? 4 : 12;
}
/** Short label shown inside a grid square. */
export function cellShort(i: number, j: number): string {
  return i === j ? RANKS[i] + RANKS[j] : j > i ? RANKS[i] + RANKS[j] : RANKS[j] + RANKS[i];
}

/** Combo id -> the two engine card ids. */
export function comboCards(combo: number): [CardId, CardId] {
  const high = Math.floor((1 + Math.sqrt(1 + 8 * combo)) / 2);
  const low = combo - (high * (high - 1)) / 2;
  return [high, low];
}
/** Combo id -> grid cell index (row * 13 + col). */
export function comboCell(combo: number): number {
  const [h, l] = comboCards(combo);
  const rh = 12 - (h >> 2); // grid row index, ace = 0
  const rl = 12 - (l >> 2);
  if (rh === rl) return rh * GRID + rh;
  const suited = cardSuit(h) === cardSuit(l);
  const hi = Math.min(rh, rl); // stronger rank has the smaller index
  const lo = Math.max(rh, rl);
  return suited ? hi * GRID + lo : lo * GRID + hi;
}

// -------------------------------------------------------------------- ranges

/** Rough, hand-made ordering of the 169 hands, strongest first. An estimate, not solver output. */
function strengthScore(i: number, j: number): number {
  const hi = 12 - Math.min(i, j); // 0..12, ace = 12
  const lo = 12 - Math.max(i, j);
  if (i === j) return 40 + hi * 3;
  const gap = hi - lo;
  return hi * 2 + lo + (j > i ? 4 : 0) - Math.max(0, gap - 1) * 1.5 + (lo >= 8 ? 3 : 0);
}

const ORDER: { cell: number; combos: number }[] = (() => {
  const all: { cell: number; combos: number; s: number }[] = [];
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) all.push({ cell: i * GRID + j, combos: cellCombos(i, j), s: strengthScore(i, j) });
  all.sort((a, b) => b.s - a.s || a.cell - b.cell);
  return all.map(({ cell, combos }) => ({ cell, combos }));
})();

/** Cell weights (0..1 per cell) for the top `pct` share of all 1326 combos. */
export function presetWeights(pct: number): number[] {
  const w = new Array<number>(CELLS).fill(0);
  let used = 0;
  const limit = Math.min(1, pct) * 1326;
  for (const { cell, combos } of ORDER) {
    if (used >= limit) break;
    w[cell] = 1;
    used += combos;
  }
  return w;
}
export const RANGE_PRESETS = [
  { label: "Top 10%", pct: 0.1 },
  { label: "Top 25%", pct: 0.25 },
  { label: "Top 50%", pct: 0.5 },
  { label: "Any hand", pct: 1 },
] as const;

export function weightedCombos(weights: number[]): number {
  let n = 0;
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) n += weights[i * GRID + j] * cellCombos(i, j);
  return n;
}
export function rangePercent(weights: number[]): number {
  return weightedCombos(weights) / 1326;
}

/** Expand the 169 cell weights to the engine's 1326-long weight array. */
export function expandRange(weights: number[]): Float32Array {
  const out = new Float32Array(1326);
  for (let high = 1; high < 52; high++) {
    for (let low = 0; low < high; low++) {
      const combo = (high * (high - 1)) / 2 + low;
      out[combo] = weights[comboCell(combo)] ?? 0;
    }
  }
  return out;
}

// ------------------------------------------------------------------- spot / config

export const BET_SIZE_CHOICES = [33, 50, 75, 125] as const;

export interface SpotSetup {
  board: CardId[]; // 5 cards for the river
  pot: number;
  stack: number;
  sizes: number[]; // bet sizes in % of pot
  allIn: boolean;
  oop: number[]; // 169 cell weights
  ip: number[];
}

export const SAMPLE_RANGE_NOTE = "Sample ranges are rough estimates. Edit them to match your game.";

export const EXAMPLE_SPOTS: { id: string; name: string; board: string[] }[] = [
  { id: "dry", name: "Dry queen-high river", board: ["Qh", "8d", "5c", "2s", "7c"] },
  { id: "paired", name: "Paired river", board: ["Kd", "9s", "4h", "9c", "2d"] },
  { id: "wet", name: "Wet river", board: ["9h", "8h", "6d", "5c", "Th"] },
];

export function boardFromText(texts: string[]): CardId[] {
  return texts.map((t) => cardId(t[0], t[1]));
}

export function defaultSetup(boardTexts: string[] = EXAMPLE_SPOTS[0].board): SpotSetup {
  return {
    board: boardFromText(boardTexts),
    pot: 12,
    stack: 100,
    sizes: [50, 125],
    allIn: true,
    oop: presetWeights(0.58),
    ip: presetWeights(0.41),
  };
}

export function setupProblem(s: SpotSetup): string | null {
  if (s.board.length !== 5) return "Pick all five board cards.";
  if (new Set(s.board).size !== 5) return "A card can only appear once on the board.";
  if (s.sizes.length === 0 && !s.allIn) return "Pick at least one bet size.";
  if (weightedCombos(s.oop) === 0 || weightedCombos(s.ip) === 0) return "Each player needs at least one hand in their range.";
  return null;
}

export interface SolveConfig {
  board: CardId[];
  ranges: [Float32Array, Float32Array];
  pot: number;
  stack: number;
  betT: number[];
  betR: number[];
  raise: number[];
  maxRaises: number;
  allin: boolean;
  rakePct: number;
  rakeCap: number;
  target: number;
  maxIter: number;
}

/** River-only config. `target` is exploitability in % of pot. */
export function buildConfig(s: SpotSetup): SolveConfig {
  const sizes = [...s.sizes].sort((a, b) => a - b);
  return {
    board: s.board,
    ranges: [expandRange(s.oop), expandRange(s.ip)],
    pot: s.pot,
    stack: s.stack,
    betT: sizes,
    betR: sizes.length ? sizes : [100],
    raise: [100],
    maxRaises: 2,
    allin: s.allIn,
    rakePct: 0,
    rakeCap: 0,
    target: 0.1,
    maxIter: 3000,
  };
}

// ---------------------------------------------------------------------- views

export interface EngineAct {
  k: string; // fold | check | call | bet | raise
  l: string;
  amt?: number;
  pc?: number;
}
export interface EngineSide {
  id: ArrayLike<number>;
  wt: ArrayLike<number>;
  ev: ArrayLike<number>;
  eq: ArrayLike<number>;
  strat?: ArrayLike<number>[];
  freq?: ArrayLike<number>;
  avgEv: number;
  avgEq: number;
  combos: number;
}
export interface EngineView {
  path: number[];
  kind: string; // 'p' = a player acts; anything else is a terminal node
  p: number;
  acts: EngineAct[];
  pot: number;
  board: number[];
  side: EngineSide[];
  trail: { t: string; p?: number; acts?: EngineAct[]; pick: number; freq?: ArrayLike<number> }[];
}

export interface CellMix {
  weight: number; // combos of this cell still in play
  mix: number[]; // per action, 0..1, sums to 1 when weight > 0
  ev: number;
  eq: number;
}

/** Aggregate the acting player's strategy into the 169 grid cells. */
export function cellMixes(view: EngineView): CellMix[] {
  const nActs = view.acts.length;
  const out: CellMix[] = Array.from({ length: CELLS }, () => ({ weight: 0, mix: new Array<number>(nActs).fill(0), ev: 0, eq: 0 }));
  const side = view.side[view.p];
  if (!side || !side.strat) return out;
  for (let h = 0; h < side.id.length; h++) {
    const w = side.wt[h];
    if (!(w > 0)) continue;
    const cell = out[comboCell(side.id[h])];
    cell.weight += w;
    for (let a = 0; a < nActs; a++) cell.mix[a] += w * side.strat[a][h];
    cell.ev += w * (Number.isFinite(side.ev[h]) ? side.ev[h] : 0);
    cell.eq += w * (Number.isFinite(side.eq[h]) ? side.eq[h] : 0);
  }
  for (const c of out) {
    if (c.weight > 0) {
      for (let a = 0; a < nActs; a++) c.mix[a] /= c.weight;
      c.ev /= c.weight;
      c.eq /= c.weight;
    }
  }
  return out;
}

export type ActionTone = "passive" | "fold" | "small" | "medium" | "large";
export function actionTone(a: EngineAct): ActionTone {
  if (a.k === "fold") return "fold";
  if (a.k === "check" || a.k === "call") return "passive";
  const pc = a.pc ?? 100;
  return pc <= 60 ? "small" : pc <= 150 ? "medium" : "large";
}
export const TONE_COLORS: Record<ActionTone, string> = {
  passive: "#1a7f4b",
  fold: "#3b5bdb",
  small: "#b85a0a",
  medium: "#b3202e",
  large: "#7a1520",
};
/** Hard-stop CSS gradient for a cell's action mix, left to right in action order. */
export function mixGradient(acts: EngineAct[], mix: number[]): string {
  let at = 0;
  const stops: string[] = [];
  mix.forEach((m, a) => {
    const color = TONE_COLORS[actionTone(acts[a])];
    const end = at + m * 100;
    stops.push(`${color} ${at.toFixed(2)}% ${end.toFixed(2)}%`);
    at = end;
  });
  return stops.length ? `linear-gradient(90deg, ${stops.join(", ")})` : "#1c1c22";
}
export function pctText(x: number): string {
  return `${Math.round(x * 100)}%`;
}
