// EXPERIMENTAL Pot-Limit Omaha river solver (heads-up). Vector-form CFR+ over 4-card hands.
// Cards 0..51 = rank*4+suit (rank 0 = deuce, suit c d h s). Player 0 (OOP) acts first.
// Hand = 4 distinct cards, sorted ascending. Showdown uses EXACTLY 2 hole cards + 3 board cards.
// Card removal is done by inclusion-exclusion over the cards of each hero hand, so a showdown
// costs O(n log n + 16n) instead of O(n^2). Not wired into the app; see docs/plo-spike.md.
const DEFAULT_MEM_LIMIT = 150e6;
const C2 = n => (n * (n - 1)) / 2, C3 = n => (n * (n - 1) * (n - 2)) / 6, C4 = n => (n * (n - 1) * (n - 2) * (n - 3)) / 24;
const handId = (a, b, c, d) => C4(d) + C3(c) + C2(b) + a; // a<b<c<d
const pairId = (a, b) => C2(b) + a;
const triId = (a, b, c) => C3(c) + C2(b) + a;

const cnt = new Int8Array(13), suitCnt = new Int8Array(4);
/** 5-card strength, bigger is better. Category * 13^5 + packed tiebreakers. */
function eval5(a, b, c, d, e) {
  cnt.fill(0); suitCnt.fill(0);
  cnt[a >> 2]++; cnt[b >> 2]++; cnt[c >> 2]++; cnt[d >> 2]++; cnt[e >> 2]++;
  suitCnt[a & 3]++; suitCnt[b & 3]++; suitCnt[c & 3]++; suitCnt[d & 3]++; suitCnt[e & 3]++;
  const flush = suitCnt[0] === 5 || suitCnt[1] === 5 || suitCnt[2] === 5 || suitCnt[3] === 5;
  let straightHigh = -1, run = 0;
  for (let r = 0; r < 13; r++) { if (cnt[r]) { run++; if (run >= 5) straightHigh = r; } else run = 0; }
  if (straightHigh < 0 && cnt[12] && cnt[0] && cnt[1] && cnt[2] && cnt[3]) straightHigh = 3; // wheel
  let cat, packed = 0, k = 0;
  const groups = [0, 0, 0, 0, 0];
  let n4 = 0, n3 = 0, n2 = 0;
  for (let m = 4; m >= 1; m--) for (let r = 12; r >= 0; r--) if (cnt[r] === m) { groups[k++] = r; if (m === 4) n4++; else if (m === 3) n3++; else if (m === 2) n2++; }
  if (straightHigh >= 0 && flush) return 8 * 371293 + straightHigh * 28561;
  if (n4) cat = 7; else if (n3 && n2) cat = 6; else if (flush) cat = 5; else if (straightHigh >= 0) return 4 * 371293 + straightHigh * 28561;
  else if (n3) cat = 3; else if (n2 === 2) cat = 2; else if (n2 === 1) cat = 1; else cat = 0;
  for (let i = 0; i < k; i++) packed = packed * 13 + groups[i];
  for (let i = k; i < 5; i++) packed *= 13;
  return cat * 371293 + packed;
}
/** Best hand using exactly 2 of the 4 hole cards and exactly 3 of the 5 board cards. */
function ploStrength(h, board) {
  let best = -1;
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 4; j++) {
    for (let x = 0; x < 3; x++) for (let y = x + 1; y < 4; y++) for (let z = y + 1; z < 5; z++) {
      const s = eval5(h[i], h[j], board[x], board[y], board[z]);
      if (s > best) best = s;
    }
  }
  return best;
}
/** Every 4-card hand that avoids the board. */
function allHands(board) {
  const live = []; const dead = new Set(board);
  for (let c = 0; c < 52; c++) if (!dead.has(c)) live.push(c);
  const out = [];
  for (let a = 0; a < live.length; a++) for (let b = a + 1; b < live.length; b++) for (let c = b + 1; c < live.length; c++) for (let d = c + 1; d < live.length; d++) out.push([live[a], live[b], live[c], live[d]]);
  return out;
}
function seeded(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
/** A random subset of all hands. fraction 1 = everything. weights are all 1. */
function sampleRange(board, fraction, seed = 1) {
  const r = seeded(seed), out = [];
  for (const h of allHands(board)) if (fraction >= 1 || r() < fraction) out.push({ cards: h, w: 1 });
  return out;
}

function makePloEngine() {
  let G = null;
  const pools = new Map();
  const get = n => { const a = pools.get(n); return a && a.length ? a.pop() : new Float64Array(n); };
  const put = x => { let a = pools.get(x.length); if (!a) pools.set(x.length, (a = [])); a.push(x); };

  // ------------------------------------------------------------------ tree
  function buildTree(cfg) {
    const P0 = cfg.pot, S = cfg.stack; let count = 0;
    const key = (to, list) => { if (!list.some(a => a.to === to)) return true; return false; };
    function make(inv, p, state) {
      // state: { facing: bool, raises, checked }
      const n = { t: 'p', p, acts: [], kids: [], inv: inv.slice(), id: count++ };
      const o = 1 - p, pot = P0 + inv[0] + inv[1];
      if (!state.facing) {
        n.acts.push({ k: 'check', to: inv[p] });
        const add = (to, pc) => { to = Math.min(to, S); if (to > inv[p] && key(to, n.acts)) n.acts.push({ k: 'bet', to, pc: Math.round(pc), allin: to >= S }); };
        for (const f of cfg.betSizes) add(inv[p] + f * pot, f * 100);
        if (cfg.allin) add(S, ((S - inv[p]) / pot) * 100);
        n.kids = n.acts.map(a => {
          if (a.k === 'check') return state.checked ? { t: 's', inv: inv.slice(), id: count++ } : make(inv, o, { facing: false, raises: 0, checked: true });
          const ni = inv.slice(); ni[p] = a.to; return make(ni, o, { facing: true, raises: 0, checked: false });
        });
      } else {
        n.acts.push({ k: 'fold', to: inv[p] }); n.acts.push({ k: 'call', to: inv[o] });
        if (state.raises < cfg.maxRaises && inv[o] < S) {
          const potAfterCall = P0 + 2 * inv[o];
          const add = (to, pc) => { to = Math.min(to, S); if (to > inv[o] && key(to, n.acts)) n.acts.push({ k: 'raise', to, pc: Math.round(pc), allin: to >= S }); };
          for (const f of cfg.raiseSizes) add(inv[o] + f * potAfterCall, f * 100);
          if (cfg.allin) add(S, ((S - inv[o]) / potAfterCall) * 100);
        }
        n.kids = n.acts.map(a => {
          if (a.k === 'fold') return { t: 'f', folder: p, inv: inv.slice(), id: count++ };
          if (a.k === 'call') { const ni = inv.slice(); ni[p] = inv[o]; return { t: 's', inv: ni, id: count++ }; }
          const ni = inv.slice(); ni[p] = a.to; return make(ni, o, { facing: true, raises: state.raises + 1, checked: false });
        });
      }
      return n;
    }
    return { root: make([0, 0], 0, { facing: false, raises: 0, checked: false }), count };
  }

  // ------------------------------------------------------------ player setup
  function setupPlayer(range, board) {
    const dead = new Set(board);
    const hands = range.filter(r => r.w > 0 && r.cards.every(c => !dead.has(c)) && new Set(r.cards).size === 4);
    const n = hands.length;
    const P = { n, cards: new Int32Array(n * 4), w: new Float64Array(n), str: new Float64Array(n), gid: new Int32Array(n), pr: new Int32Array(n * 6), tr: new Int32Array(n * 4), twin: new Int32Array(n).fill(-1), ord: null };
    hands.forEach((r, i) => {
      const c = r.cards.slice().sort((a, b) => a - b);
      for (let k = 0; k < 4; k++) P.cards[i * 4 + k] = c[k];
      P.w[i] = r.w; P.str[i] = ploStrength(c, board); P.gid[i] = handId(c[0], c[1], c[2], c[3]);
      let q = 0; for (let x = 0; x < 3; x++) for (let y = x + 1; y < 4; y++) P.pr[i * 6 + q++] = pairId(c[x], c[y]);
      q = 0; for (let x = 0; x < 2; x++) for (let y = x + 1; y < 3; y++) for (let z = y + 1; z < 4; z++) P.tr[i * 4 + q++] = triId(c[x], c[y], c[z]);
    });
    P.ord = Int32Array.from({ length: n }, (_, i) => i).sort((a, b) => P.str[a] - P.str[b]);
    return P;
  }

  // ---------------------------------------------------- card-removal queries
  const accT = { tot: 0, c: new Float64Array(52), pr: new Float64Array(1326), tr: new Float64Array(22100) };
  const reset = () => { accT.tot = 0; accT.c.fill(0); accT.pr.fill(0); accT.tr.fill(0); };
  function add(P, j, w) {
    if (w === 0) return;
    accT.tot += w;
    const b = j * 4, q = j * 6, t = j * 4;
    accT.c[P.cards[b]] += w; accT.c[P.cards[b + 1]] += w; accT.c[P.cards[b + 2]] += w; accT.c[P.cards[b + 3]] += w;
    for (let k = 0; k < 6; k++) accT.pr[P.pr[q + k]] += w;
    for (let k = 0; k < 4; k++) accT.tr[P.tr[t + k]] += w;
  }
  /** Weight of added opponent hands that share no card with hero hand i (twin term added by caller). */
  function query(H, i) {
    const b = i * 4, q = i * 6, t = i * 4;
    let v = accT.tot - accT.c[H.cards[b]] - accT.c[H.cards[b + 1]] - accT.c[H.cards[b + 2]] - accT.c[H.cards[b + 3]];
    for (let k = 0; k < 6; k++) v += accT.pr[H.pr[q + k]];
    for (let k = 0; k < 4; k++) v -= accT.tr[H.tr[t + k]];
    return v;
  }
  function foldValue(p, r, out, val) {
    const H = G.P[p], O = G.P[1 - p]; reset();
    for (let j = 0; j < O.n; j++) add(O, j, r[j]);
    for (let i = 0; i < H.n; i++) { let c = query(H, i); const tw = H.twin[i]; if (tw >= 0) c += r[tw]; out[i] = val * c; }
  }
  let Lw = new Float64Array(0), LEw = new Float64Array(0);
  function showdownValue(p, r, out, win, lose) {
    const H = G.P[p], O = G.P[1 - p];
    if (Lw.length < H.n) { Lw = new Float64Array(H.n); LEw = new Float64Array(H.n); }
    reset(); let j = 0, a = 0;
    while (a < H.n) {
      const s = H.str[H.ord[a]];
      while (j < O.n && O.str[O.ord[j]] < s) { add(O, O.ord[j], r[O.ord[j]]); j++; }
      let e = a; while (e < H.n && H.str[H.ord[e]] === s) e++;
      for (let x = a; x < e; x++) Lw[H.ord[x]] = query(H, H.ord[x]);
      while (j < O.n && O.str[O.ord[j]] === s) { add(O, O.ord[j], r[O.ord[j]]); j++; }
      for (let x = a; x < e; x++) { const i = H.ord[x]; let v = query(H, i); const tw = H.twin[i]; if (tw >= 0) v += r[tw]; LEw[i] = v; }
      a = e;
    }
    while (j < O.n) { add(O, O.ord[j], r[O.ord[j]]); j++; }
    for (let i = 0; i < H.n; i++) { let tc = query(H, i); const tw = H.twin[i]; if (tw >= 0) tc += r[tw]; out[i] = win * Lw[i] - lose * (tc - LEw[i]); }
  }

  // ----------------------------------------------------------------- CFR
  function strat(node, store, n, mode) {
    // returns one pooled array per action: per-hand probabilities from regrets (mode 0) or averages (mode 1)
    const A = node.acts.length, src = mode === 0 ? node.R : node.S, out = [];
    for (let a = 0; a < A; a++) out.push(get(n));
    const tot = get(n); tot.fill(0);
    for (let a = 0; a < A; a++) { const o = a * n; for (let h = 0; h < n; h++) tot[h] += src[o + h]; }
    for (let a = 0; a < A; a++) { const o = a * n, sa = out[a]; for (let h = 0; h < n; h++) sa[h] = tot[h] > 1e-12 ? src[o + h] / tot[h] : 1 / A; }
    put(tot); return out;
  }
  // mode 0 train (current strategies), 1 evaluate average, 2 best response for p
  function walk(node, p, self, opp, t, mode) {
    const H = G.P[p], n = H.n;
    if (node.t === 's') { const out = get(n); showdownValue(p, opp, out, G.P0 / 2 + node.inv[1 - p], G.P0 / 2 + node.inv[p]); return out; }
    if (node.t === 'f') { const out = get(n), val = node.folder === p ? -(G.P0 / 2 + node.inv[p]) : G.P0 / 2 + node.inv[1 - p]; foldValue(p, opp, out, val); return out; }
    const A = node.acts.length, q = node.p;
    if (q === p) {
      const sig = mode === 2 ? null : strat(node, null, n, mode === 0 ? 0 : 1), vals = [], out = get(n);
      for (let a = 0; a < A; a++) {
        let s2 = self;
        if (mode !== 2) { s2 = get(n); for (let h = 0; h < n; h++) s2[h] = self[h] * sig[a][h]; }
        vals.push(walk(node.kids[a], p, s2, opp, t, mode));
        if (mode !== 2) put(s2);
      }
      if (mode === 2) { for (let h = 0; h < n; h++) { let m = -Infinity; for (let a = 0; a < A; a++) if (vals[a][h] > m) m = vals[a][h]; out[h] = m; } }
      else {
        out.fill(0);
        for (let a = 0; a < A; a++) for (let h = 0; h < n; h++) out[h] += sig[a][h] * vals[a][h];
        if (mode === 0) for (let a = 0; a < A; a++) { const o = a * n, va = vals[a], sa = sig[a]; for (let h = 0; h < n; h++) { const r = node.R[o + h] + va[h] - out[h]; node.R[o + h] = r > 0 ? r : 0; node.S[o + h] += t * self[h] * sa[h]; } }
        for (const s of sig) put(s);
      }
      for (const v of vals) put(v);
      return out;
    }
    const m = G.P[1 - p].n, sig = strat(node, null, m, mode === 0 ? 0 : 1), out = get(n); out.fill(0);
    for (let a = 0; a < A; a++) {
      const o2 = get(m); for (let h = 0; h < m; h++) o2[h] = opp[h] * sig[a][h];
      const v = walk(node.kids[a], p, self, o2, t, mode);
      for (let h = 0; h < n; h++) out[h] += v[h];
      put(v); put(o2);
    }
    for (const s of sig) put(s);
    return out;
  }
  function eachNode(node, fn) { if (node.t !== 'p') return; fn(node); node.kids.forEach(k => eachNode(k, fn)); }

  function start(cfg) {
    const c = { betSizes: [0.5, 1], raiseSizes: [1], maxRaises: 1, allin: true, memLimitBytes: DEFAULT_MEM_LIMIT, ...cfg };
    if (c.board.length !== 5) throw new Error('river only: pass 5 board cards');
    const { root, count } = buildTree(c);
    const P = [setupPlayer(c.ranges[0], c.board), setupPlayer(c.ranges[1], c.board)];
    if (!P[0].n || !P[1].n) throw new Error('each player needs at least one hand');
    const gmap = new Map(); P[1].gid.forEach((g, i) => gmap.set(g, i));
    P[0].gid.forEach((g, i) => { const j = gmap.get(g); if (j !== undefined) { P[0].twin[i] = j; } });
    const gmap0 = new Map(); P[0].gid.forEach((g, i) => gmap0.set(g, i));
    P[1].gid.forEach((g, i) => { const j = gmap0.get(g); if (j !== undefined) P[1].twin[i] = j; });
    let bytes = 0; const nodes = [];
    eachNode(root, nd => { nodes.push(nd); bytes += 2 * 4 * nd.acts.length * P[nd.p].n; });
    if (bytes > c.memLimitBytes) throw new Error(`too big: needs ${(bytes / 1e6).toFixed(0)} MB, limit ${(c.memLimitBytes / 1e6).toFixed(0)} MB`);
    for (const nd of nodes) { nd.R = new Float32Array(nd.acts.length * P[nd.p].n); nd.S = new Float32Array(nd.acts.length * P[nd.p].n); }
    G = { cfg: c, root, P, P0: c.pot, t: 0, nodes };
    return { nodes: nodes.length, mb: bytes / 1e6, hands: [P[0].n, P[1].n] };
  }
  function iterate() {
    G.t++;
    for (let p = 0; p < 2; p++) {
      const v = walk(G.root, p, G.P[p].w, G.P[1 - p].w, G.t, 0); put(v);
    }
  }
  function quality() {
    const val = [0, 0], br = [0, 0];
    for (let p = 0; p < 2; p++) {
      const w = G.P[p].w;
      let v = walk(G.root, p, w, G.P[1 - p].w, 0, 1); for (let h = 0; h < v.length; h++) val[p] += w[h] * v[h]; put(v);
      v = walk(G.root, p, w, G.P[1 - p].w, 0, 2); for (let h = 0; h < v.length; h++) br[p] += w[h] * v[h]; put(v);
    }
    const z = get(G.P[0].n); foldValue(0, G.P[1].w, z, 1);
    let Z = 0; for (let h = 0; h < z.length; h++) Z += G.P[0].w[h] * z[h]; put(z);
    return { expl: ((br[0] + br[1]) / 2 / Z / G.P0) * 100, ev: [val[0] / Z, val[1] / Z], iter: G.t, zeroSum: (val[0] + val[1]) / Z };
  }
  /** Average strategy at the root, per action: share of each player's range. */
  function rootMix() {
    const nd = G.root, n = G.P[0].n, s = strat(nd, null, n, 1); let T = 0; const f = nd.acts.map(() => 0);
    for (let h = 0; h < n; h++) { T += G.P[0].w[h]; nd.acts.forEach((_, a) => (f[a] += G.P[0].w[h] * s[a][h])); }
    s.forEach(put); return nd.acts.map((a, i) => ({ k: a.k, pc: a.pc ?? null, freq: f[i] / T }));
  }
  return { start, iterate, quality, rootMix, game: () => G };
}
if (typeof module !== 'undefined') module.exports = { makePloEngine, eval5, ploStrength, allHands, sampleRange, handId };
