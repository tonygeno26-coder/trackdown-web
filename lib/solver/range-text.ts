/**
 * Read and write ranges in the text format most solvers export, for example
 *   66+,A8s+,A5s-A4s,AJo+,K9s+,KQo,QTs+,JTs,96s+,KK:0.5
 * Supported: pairs (TT), suited (AKs), offsuit (AKo), both (AK), "+" and "-" ranges,
 * per-hand weights ("KK:0.5" or "KK:50%"), and Pio-style blocks ("[50]QQ,JJ[/50]").
 * Not supported: specific suits such as AhKd. The editor works on the 169-hand grid.
 * Weights are 0..1 per grid cell, laid out like the rest of the solver code (row * 13 + col).
 */
import { CELLS, GRID, cellCombos } from "@/lib/solver/spot";

const R = "AKQJT98765432"; // index 0 = ace, same order as the grid

export type ParseResult = { ok: true; weights: number[]; hands: number } | { ok: false; error: string };

const ri = (ch: string) => R.indexOf(ch.toUpperCase());
const suitedCell = (hi: number, lo: number) => hi * GRID + lo;
const offsuitCell = (hi: number, lo: number) => lo * GRID + hi;

interface Spec { hi: number; lo: number; kind: "pair" | "s" | "o" | "both" }

function parseHand(t: string): Spec | string {
  if (/^[AKQJT98765432][cdhs][AKQJT98765432][cdhs]$/i.test(t)) return `"${t}" names exact suits. Use hands like AKs or AKo; the editor works on the 169-hand grid.`;
  const m = /^([AKQJT98765432])([AKQJT98765432])([so]?)$/i.exec(t);
  if (!m) return `Could not read "${t}".`;
  const a = ri(m[1]), b = ri(m[2]), suf = m[3].toLowerCase();
  if (a === b) return suf ? `"${t}": pairs have no s or o.` : { hi: a, lo: a, kind: "pair" };
  return { hi: Math.min(a, b), lo: Math.max(a, b), kind: suf === "s" ? "s" : suf === "o" ? "o" : "both" };
}
function cellsOf(sp: Spec): number[] {
  if (sp.kind === "pair") return [sp.hi * GRID + sp.hi];
  if (sp.kind === "s") return [suitedCell(sp.hi, sp.lo)];
  if (sp.kind === "o") return [offsuitCell(sp.hi, sp.lo)];
  return [suitedCell(sp.hi, sp.lo), offsuitCell(sp.hi, sp.lo)];
}
function expand(base: string, plus: boolean, dash: string | null): number[] | string {
  const a = parseHand(base);
  if (typeof a === "string") return a;
  const out: number[] = [];
  if (plus) {
    if (a.kind === "pair") { for (let i = a.hi; i >= 0; i--) out.push(i * GRID + i); return out; }
    for (let lo = a.lo; lo > a.hi; lo--) out.push(...cellsOf({ ...a, lo }));
    return out;
  }
  if (dash !== null) {
    const b = parseHand(dash);
    if (typeof b === "string") return b;
    if ((a.kind === "pair") !== (b.kind === "pair")) return `"${base}-${dash}" mixes a pair and a non-pair.`;
    if (a.kind === "pair") { const [x, y] = [Math.min(a.hi, b.hi), Math.max(a.hi, b.hi)]; for (let i = x; i <= y; i++) out.push(i * GRID + i); return out; }
    if (a.kind !== b.kind) return `"${base}-${dash}" mixes suited and offsuit.`;
    if (a.hi === b.hi) { const [x, y] = [Math.min(a.lo, b.lo), Math.max(a.lo, b.lo)]; for (let lo = x; lo <= y; lo++) out.push(...cellsOf({ ...a, lo })); return out; }
    if (a.lo - a.hi !== b.lo - b.hi) return `"${base}-${dash}" needs both ends to have the same gap.`;
    const [x, y] = a.hi < b.hi ? [a, b] : [b, a];
    for (let k = 0; x.hi + k <= y.hi; k++) out.push(...cellsOf({ ...x, hi: x.hi + k, lo: x.lo + k }));
    return out;
  }
  return cellsOf(a);
}
function parseWeight(s: string): number | null {
  const pct = /^(\d+(?:\.\d+)?)%$/.exec(s);
  const w = pct ? Number(pct[1]) / 100 : /^(\d*\.?\d+)$/.test(s) ? Number(s) : NaN;
  return Number.isFinite(w) && w >= 0 && w <= 1 ? w : null;
}

export function parseRange(text: string): ParseResult {
  const src = text.trim();
  if (!src) return { ok: false, error: "Type or paste a range, for example 66+,AJs+,KQs,AQo+." };
  const weights = new Array<number>(CELLS).fill(0);
  const parts: { text: string; w: number }[] = [];
  const re = /\[(\d+(?:\.\d+)?)\]([\s\S]*?)\[\/\1\]|([^[\]]+)/g;
  let m: RegExpExecArray | null, consumed = 0;
  while ((m = re.exec(src))) {
    consumed += m[0].length;
    if (m[2] !== undefined) {
      const w = Number(m[1]) / 100;
      if (!(w >= 0 && w <= 1)) return { ok: false, error: `Weight [${m[1]}] must be between 0 and 100.` };
      parts.push({ text: m[2], w });
    } else parts.push({ text: m[3], w: 1 });
  }
  if (consumed !== src.length) return { ok: false, error: "Check the square brackets: each [50] needs a matching [/50]." };
  for (const part of parts) {
    for (const raw of part.text.split(/[,\s]+/).filter(Boolean)) {
      const wm = /^(.*?):([^:]*)$/.exec(raw);
      const body = wm ? wm[1] : raw;
      let w = part.w;
      if (wm) { const pw = parseWeight(wm[2]); if (pw === null) return { ok: false, error: `Weight in "${raw}" must be between 0 and 1 (or 0% to 100%).` }; w = pw; }
      const dm = /^([^+-]+)(\+|-([^+-]+))?$/.exec(body);
      if (!dm) return { ok: false, error: `Could not read "${raw}".` };
      const cells = expand(dm[1], dm[2] === "+", dm[3] ?? null);
      if (typeof cells === "string") return { ok: false, error: cells };
      for (const c of cells) weights[c] = w;
    }
  }
  let hands = 0;
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) hands += weights[i * GRID + j] * cellCombos(i, j);
  if (hands === 0) return { ok: false, error: "That range has no hands in it." };
  return { ok: true, weights, hands };
}

// ------------------------------------------------------------------- writer

const nm = (hi: number, lo: number, k: "pair" | "s" | "o") => (k === "pair" ? R[hi] + R[hi] : R[hi] + R[lo] + k);

function runs(sorted: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const v of sorted) {
    const last = out[out.length - 1];
    if (last && last[1] === v - 1) last[1] = v; else out.push([v, v]);
  }
  return out;
}
function compress(cells: number[]): string[] {
  const set = new Set(cells), out: string[] = [];
  const pairs = runs([...Array(GRID).keys()].filter((i) => set.has(i * GRID + i)));
  for (const [a, b] of pairs) out.push(a === b ? nm(a, a, "pair") : a === 0 ? `${R[b]}${R[b]}+` : `${R[a]}${R[a]}-${R[b]}${R[b]}`);
  for (const kind of ["s", "o"] as const) {
    for (let hi = 0; hi < GRID; hi++) {
      const los: number[] = [];
      for (let lo = hi + 1; lo < GRID; lo++) if (set.has(kind === "s" ? suitedCell(hi, lo) : offsuitCell(hi, lo))) los.push(lo);
      for (const [a, b] of runs(los)) {
        if (a === b) out.push(nm(hi, a, kind));
        else if (a === hi + 1) out.push(`${R[hi]}${R[b]}${kind}+`);
        else out.push(`${nm(hi, a, kind)}-${nm(hi, b, kind)}`);
      }
    }
  }
  return out;
}
export function rangeToText(weights: number[]): string {
  const byWeight = new Map<number, number[]>();
  for (let c = 0; c < CELLS; c++) {
    const w = Math.round(weights[c] * 1000) / 1000;
    if (w > 0) byWeight.set(w, [...(byWeight.get(w) ?? []), c]);
  }
  const out: string[] = [];
  for (const [w, cells] of [...byWeight.entries()].sort((a, b) => b[0] - a[0])) {
    for (const t of compress(cells)) out.push(w >= 1 ? t : `${t}:${w}`);
  }
  return out.join(",");
}
