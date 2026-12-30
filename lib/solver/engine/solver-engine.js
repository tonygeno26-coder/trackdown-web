// Heads-up turn/river solver: vector-form Discounted CFR over every hole-card combo.
// Cards are 0..51 = rank*4+suit (rank 0 = deuce, suit c d h s). Player 0 acts first (OOP).
// Cap on solver arrays. The original desktop value was 1.6e9. 150 MB is a starting point for
// phones and MUST be tuned on the oldest supported iPhone (see docs/solver).
const DEFAULT_MEM_LIMIT = 150e6;
function makeEngine() {
  const CARDS = [];                       // combo id -> [low, high]
  for (let b = 1; b < 52; b++) for (let a = 0; a < b; a++) CARDS.push([a, b]);

  // ---- 7-card evaluator: bigger is better ----
  const cnt = new Int8Array(13), sm = new Int32Array(4), sc = new Int8Array(4);
  function straight(m) {
    for (let h = 12; h >= 4; h--) if (((m >> (h - 4)) & 31) === 31) return h;
    return (m & 0x100f) === 0x100f ? 3 : -1;
  }
  function eval7(c) {
    cnt.fill(0); sm.fill(0); sc.fill(0);
    let m = 0;
    for (let i = 0; i < 7; i++) { const r = c[i] >> 2, s = c[i] & 3; cnt[r]++; sm[s] |= 1 << r; sc[s]++; m |= 1 << r; }
    const top = (mask, n) => { let v = 0; for (let r = 12; r >= 0 && n; r--) if (mask >> r & 1) { v = v * 13 + r; n--; } while (n-- > 0) v *= 13; return v; };
    const K = 371293; // 13^5
    let fl = -1;
    for (let s = 0; s < 4; s++) if (sc[s] >= 5) fl = s;
    if (fl >= 0) { const h = straight(sm[fl]); if (h >= 0) return 8 * K + h; }
    let q = -1, t = -1, t2 = -1, p = -1, p2 = -1;
    for (let r = 12; r >= 0; r--) {
      if (cnt[r] === 4) q = r;
      else if (cnt[r] === 3) { if (t < 0) t = r; else if (t2 < 0) t2 = r; }
      else if (cnt[r] === 2) { if (p < 0) p = r; else if (p2 < 0) p2 = r; }
    }
    if (q >= 0) return 7 * K + q * 13 + top(m & ~(1 << q), 1);
    if (t >= 0 && (t2 >= 0 || p >= 0)) return 6 * K + t * 13 + Math.max(t2, p);
    if (fl >= 0) return 5 * K + top(sm[fl], 5);
    const st = straight(m);
    if (st >= 0) return 4 * K + st;
    if (t >= 0) return 3 * K + t * 169 + top(m & ~(1 << t), 2);
    if (p2 >= 0) return 2 * K + (p * 13 + p2) * 13 + top(m & ~(1 << p) & ~(1 << p2), 1);
    if (p >= 0) return K + p * 2197 + top(m & ~(1 << p), 3);
    return top(m, 5);
  }

  let G = null;                           // the current game
  const pool = []; let sp = 0;
  const get = () => { if (sp === pool.length) pool.push(new Float64Array(1326)); return pool[sp++]; };

  function build(cfg) {
    const g = { cfg, n: 0, bytes: 0, iter: 0, hands: [], w: [], same: [], rivers: [] };
    const onBoard = new Uint8Array(52); cfg.board.forEach(c => onBoard[c] = 1);
    const idx = [];
    for (let p = 0; p < 2; p++) {
      const ids = [];
      for (let i = 0; i < 1326; i++) if (cfg.ranges[p][i] > 0 && !onBoard[CARDS[i][0]] && !onBoard[CARDS[i][1]]) ids.push(i);
      if (!ids.length) throw Error((p ? 'IP' : 'OOP') + ' has no hands left on this board.');
      g.hands[p] = { id: Int16Array.from(ids), a: Uint8Array.from(ids, i => CARDS[i][0]), b: Uint8Array.from(ids, i => CARDS[i][1]), n: ids.length };
      g.w[p] = Float64Array.from(ids, i => cfg.ranges[p][i]);
      idx[p] = new Int16Array(1326).fill(-1); ids.forEach((id, i) => idx[p][id] = i);
    }
    for (let p = 0; p < 2; p++) g.same[p] = Int16Array.from(g.hands[p].id, id => idx[1 - p][id]);
    const turn = cfg.board.length === 4;
    const rc = turn ? [...Array(52).keys()].filter(c => !onBoard[c]) : [-1];
    for (const c of rc) {
      const R = { card: c, ord: [], str: [], blk: [] }, seven = cfg.board.slice(); if (c >= 0) seven.push(c);
      for (let p = 0; p < 2; p++) {
        const H = g.hands[p], ok = [], blk = [], s = new Int32Array(H.n);
        for (let i = 0; i < H.n; i++) {
          if (H.a[i] === c || H.b[i] === c) { blk.push(i); continue; }
          seven[5] = H.a[i]; seven[6] = H.b[i]; s[i] = eval7(seven); ok.push(i);
        }
        ok.sort((x, y) => s[x] - s[y]);
        R.ord[p] = Int16Array.from(ok); R.str[p] = Int32Array.from(ok, i => s[i]); R.blk[p] = Int16Array.from(blk);
      }
      g.rivers.push(R);
    }
    const P = cfg.pot, S = cfg.stack, r2 = x => Math.round(x * 100) / 100;
    const rake = pot => Math.min(pot * cfg.rakePct / 100, cfg.rakeCap);
    const LIMIT = cfg.memLimitBytes || DEFAULT_MEM_LIMIT;   // phone-safe default; pass cfg.memLimitBytes to raise it
    function player(street, p, inv, base, raises, inc, r, checked) {
      const o = 1 - p, face = r2(inv[o] - inv[p]), acts = [], kids = [];
      const nd = { t: 'p', p, inv, street, r, acts, kids };
      if (face > 0) {
        acts.push({ k: 'fold', l: 'Fold' });
        kids.push({ t: 'f', w: o, inv, r });
        const i2 = [inv[o], inv[o]];
        acts.push({ k: 'call', l: 'Call', amt: face });
        kids.push(close(street, i2, r));
      } else {
        acts.push({ k: 'check', l: 'Check' });
        kids.push(checked ? close(street, inv, r) : player(street, o, inv, base, raises, inc, r, true));
      }
      const left = r2(S - inv[p]);
      if (left > face && inv[o] < S && raises <= cfg.maxRaises) {
        const potC = P + 2 * inv[o], sizes = face > 0 ? cfg.raise : street === 'turn' ? cfg.betT : cfg.betR, tos = new Map();
        const add = (to, pc) => {
          to = r2(Math.max(to, inv[o] + inc));
          if (to >= S || (S - to) < 0.1 * (P + 2 * to)) to = S;   // tiny leftover stack becomes a shove
          if (!tos.has(to)) tos.set(to, pc);
        };
        for (const f of sizes) add(inv[o] + f / 100 * potC, f);
        if (cfg.allin) add(S, 0);
        [...tos.keys()].sort((x, y) => x - y).forEach(to => {
          const i2 = inv.slice(); i2[p] = to;
          const pc = Math.round((to - inv[o]) / potC * 100);
          acts.push({ k: face > 0 ? 'raise' : 'bet', l: to === S ? 'All-in' : face > 0 ? 'Raise' : 'Bet', amt: r2(to - base), pc });
          kids.push(player(street, o, i2, base, raises + 1, r2(to - inv[o]), r, true));
        });
      }
      const A = acts.length, N = g.hands[p].n;
      g.n++; g.bytes += A * N * 8;
      if (g.bytes > LIMIT) throw Error('That tree is too big for a browser. Use fewer bet sizes, fewer raises or tighter ranges.');
      return nd;
    }
    function close(street, inv, r) {
      if (street === 'turn') {
        const all = inv[0] >= S;
        return { t: 'c', inv, kids: g.rivers.map((_, i) => all ? { t: 's', inv, r: i } : player('river', 0, inv, inv[0], 0, 0.01, i, false)) };
      }
      return { t: 's', inv, r };
    }
    g.root = player(turn ? 'turn' : 'river', 0, [0, 0], 0, 0, 0.01, turn ? -1 : 0, false);
    (function alloc(n) {
      if (n.t === 'p') { const z = n.acts.length * g.hands[n.p].n; n.R = new Float32Array(z); n.S = new Float32Array(z); }
      if (n.t === 'f') { const m = Math.min(...n.inv); n.win = P + m - rake(P + 2 * m); n.lose = -n.inv[1 - n.w]; }
      if (n.t === 's') { const m = n.inv[0], k = rake(P + 2 * m); n.win = P + m - k; n.lose = -m; n.tie = (P - k) / 2; }
      if (n.kids) n.kids.forEach(alloc);
    })(g.root);
    return g;
  }

  const card = new Float64Array(52);
  // Opponent weight that can coexist with each of p's hands.
  function compat(p, ro, out) {
    const O = G.hands[1 - p], M = G.hands[p], same = G.same[p]; let T = 0; card.fill(0);
    for (let j = 0; j < O.n; j++) { const x = ro[j]; if (x) { T += x; card[O.a[j]] += x; card[O.b[j]] += x; } }
    for (let i = 0; i < M.n; i++) out[i] = T - card[M.a[i]] - card[M.b[i]] + (same[i] >= 0 ? ro[same[i]] : 0);
    return T;
  }
  function showdown(r, p, ro, out, W, L, Ti) {
    const o = 1 - p, V = G.rivers[r], O = G.hands[o], M = G.hands[p], mo = V.ord[p], ms = V.str[p], oo = V.ord[o], os = V.str[o];
    const T = compat(p, ro, out);
    if (!T) { out.fill(0, 0, M.n); return; }
    for (let i = 0; i < M.n; i++) out[i] *= Ti;
    for (let k = 0; k < V.blk[p].length; k++) out[V.blk[p][k]] = 0;
    let s = 0, j = 0; card.fill(0); const dw = W - Ti, dl = L - Ti;
    for (let k = 0; k < mo.length; k++) {
      while (j < oo.length && os[j] < ms[k]) { const h = oo[j++], x = ro[h]; s += x; card[O.a[h]] += x; card[O.b[h]] += x; }
      const i = mo[k]; out[i] += dw * (s - card[M.a[i]] - card[M.b[i]]);
    }
    s = 0; j = oo.length - 1; card.fill(0);
    for (let k = mo.length - 1; k >= 0; k--) {
      while (j >= 0 && os[j] > ms[k]) { const h = oo[j--], x = ro[h]; s += x; card[O.a[h]] += x; card[O.b[h]] += x; }
      const i = mo[k]; out[i] += dl * (s - card[M.a[i]] - card[M.b[i]]);
    }
  }
  function terminal(n, p, ro, out) {
    if (n.t === 'f') { compat(p, ro, out); const v = n.w === p ? n.win : n.lose, N = G.hands[p].n; for (let i = 0; i < N; i++) out[i] *= v; }
    else showdown(n.r, p, ro, out, n.win, n.lose, n.tie);
  }
  // src regrets or strategy sums -> per-hand action probabilities
  const tot = new Float64Array(1326);
  function normal(src, A, N, sig) {
    const u = 1e-30;                      // tiny floor: no positive regret means play uniformly
    for (let i = 0; i < N; i++) tot[i] = u * A;
    for (let a = 0, k = 0; a < A; a++) { const s = sig[a]; for (let i = 0; i < N; i++, k++) { const x = Math.max(src[k], 0) + u; s[i] = x; tot[i] += x - u; } }
    for (let i = 0; i < N; i++) tot[i] = 1 / tot[i];
    for (let a = 0; a < A; a++) { const s = sig[a]; for (let i = 0; i < N; i++) s[i] *= tot[i]; }
  }
  let dp, dn, ds;
  function cfr(n, p, rm, ro, out) {
    if (n.t === 'f' || n.t === 's') return terminal(n, p, ro, out);
    const N = G.hands[p].n, NO = G.hands[1 - p].n, sp0 = sp;
    if (n.t === 'c') {
      out.fill(0, 0, N); const m = get(), o = get(), v = get();
      for (let r = 0; r < n.kids.length; r++) {
        const V = G.rivers[r], bm = V.blk[p], bo = V.blk[1 - p];
        for (let i = 0; i < N; i++) m[i] = rm[i]; for (let i = 0; i < NO; i++) o[i] = ro[i];
        for (let k = 0; k < bm.length; k++) m[bm[k]] = 0; for (let k = 0; k < bo.length; k++) o[bo[k]] = 0;
        cfr(n.kids[r], p, m, o, v);
        for (let k = 0; k < bm.length; k++) v[bm[k]] = 0;
        for (let i = 0; i < N; i++) out[i] += v[i] / 44;
      }
      sp = sp0; return;
    }
    const A = n.acts.length, sig = []; for (let a = 0; a < A; a++) sig.push(get());
    out.fill(0, 0, N);
    if (n.p === p) {
      normal(n.R, A, N, sig); const vs = [], m = get();
      for (let a = 0; a < A; a++) {
        const v = get(), s = sig[a]; vs.push(v);
        for (let i = 0; i < N; i++) m[i] = rm[i] * s[i];
        cfr(n.kids[a], p, m, ro, v);
        for (let i = 0; i < N; i++) out[i] += s[i] * v[i];
      }
      const R = n.R, S = n.S;
      for (let a = 0, k = 0; a < A; a++) { const v = vs[a], s = sig[a]; for (let i = 0; i < N; i++, k++) { const x = R[k]; R[k] = Math.max(x, 0) * dp + Math.min(x, 0) * dn + v[i] - out[i]; S[k] = S[k] * ds + rm[i] * s[i]; } }
    } else {
      normal(n.R, A, NO, sig); const o = get(), v = get();
      for (let a = 0; a < A; a++) {
        const s = sig[a]; let any = 0;
        for (let i = 0; i < NO; i++) any += o[i] = ro[i] * s[i];
        if (!any) continue;
        cfr(n.kids[a], p, rm, o, v);
        for (let i = 0; i < N; i++) out[i] += v[i];
      }
    }
    sp = sp0;
  }
  // Value of the average strategy (br=false) or of a best response to it (br=true).
  function value(n, p, ro, out, br) {
    if (n.t === 'f' || n.t === 's') return terminal(n, p, ro, out);
    const N = G.hands[p].n, NO = G.hands[1 - p].n, sp0 = sp;
    if (n.t === 'c') {
      out.fill(0, 0, N); const o = get(), v = get();
      for (let r = 0; r < n.kids.length; r++) {
        const V = G.rivers[r], bm = V.blk[p], bo = V.blk[1 - p];
        for (let i = 0; i < NO; i++) o[i] = ro[i]; for (let k = 0; k < bo.length; k++) o[bo[k]] = 0;
        value(n.kids[r], p, o, v, br);
        for (let k = 0; k < bm.length; k++) v[bm[k]] = 0;
        for (let i = 0; i < N; i++) out[i] += v[i] / 44;
      }
      sp = sp0; return;
    }
    const A = n.acts.length, mine = n.p === p, sig = []; for (let a = 0; a < A; a++) sig.push(get());
    normal(n.S, A, mine ? N : NO, sig);
    const v = get(), o = get(); out.fill(mine && br ? -Infinity : 0, 0, N);
    for (let a = 0; a < A; a++) {
      const s = sig[a];
      if (mine) {
        value(n.kids[a], p, ro, v, br);
        if (br) for (let i = 0; i < N; i++) { if (v[i] > out[i]) out[i] = v[i]; }
        else for (let i = 0; i < N; i++) out[i] += s[i] * v[i];
      } else {
        for (let i = 0; i < NO; i++) o[i] = ro[i] * s[i];
        value(n.kids[a], p, o, v, br);
        for (let i = 0; i < N; i++) out[i] += v[i];
      }
    }
    sp = sp0;
  }
  const dot = (a, b, n) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };

  function start(cfg) { G = null; G = build(cfg);
    const c = get(); compat(0, G.w[1], c); G.mass = dot(G.w[0], c, G.hands[0].n); sp = 0;
    if (!(G.mass > 1e-9)) { G = null; throw Error('These two ranges block each other completely, so no deal is possible.'); }
    return { nodes: G.n, mb: Math.round(G.bytes / 1e6), hands: [G.hands[0].n, G.hands[1].n] };
  }
  function iterate() {
    const t = G.iter++; const a = Math.pow(t, 1.5); dp = a / (a + 1); dn = 0.5; ds = (t / (t + 1)) ** 2;
    const out = get();
    for (let p = 0; p < 2; p++) cfr(G.root, p, G.w[p], G.w[1 - p], out);
    sp = 0;
  }
  function quality() {
    const v = get(), r = { ev: [], gain: 0 };
    for (let p = 0; p < 2; p++) {
      value(G.root, p, G.w[1 - p], v, false); const ev = dot(G.w[p], v, G.hands[p].n) / G.mass;
      value(G.root, p, G.w[1 - p], v, true); r.gain += dot(G.w[p], v, G.hands[p].n) / G.mass - ev; r.ev[p] = ev;
    }
    sp = 0; r.expl = r.gain / 2 / G.cfg.pot * 100; r.iter = G.iter; return r;
  }
  function equity(r, p, ro, out) {
    const N = G.hands[p].n;
    if (r >= 0) return showdown(r, p, ro, out, 1, 0, 0.5);
    out.fill(0, 0, N); const o = get(), v = get(), NO = G.hands[1 - p].n;
    G.rivers.forEach((V, k) => {
      for (let i = 0; i < NO; i++) o[i] = ro[i]; for (const b of V.blk[1 - p]) o[b] = 0;
      showdown(k, p, o, v, 1, 0, 0.5); for (let i = 0; i < N; i++) out[i] += v[i] / 44;
    });
    sp -= 2;
  }
  // Everything the page shows for one point in the tree. path: action index, or a card id at the river deal.
  function view(path) {
    if (!G) return null;
    sp = 0;
    let n = G.root; const reach = [G.w[0].slice(), G.w[1].slice()], trail = []; let river = -1, used = [];
    const sigOf = n => { const A = n.acts.length, N = G.hands[n.p].n, s = n.acts.map(() => new Float64Array(N)); normal(n.S, A, N, s); return s; };
    const freq = (n, s) => { const p = n.p, c = new Float64Array(1326); compat(p, reach[1 - p], c); let T = 0; const f = s.map(() => 0); for (let i = 0; i < G.hands[p].n; i++) { const w = reach[p][i] * c[i]; T += w; s.forEach((x, a) => f[a] += w * x[i]); } return f.map(x => T > 0 ? x / T : 0); };
    for (const step of [...path, null]) {
      if (n.t === 'p') {
        const s = sigOf(n), ok = step !== null && step < n.acts.length && n.kids[step];
        trail.push({ t: 'p', p: n.p, street: n.street, acts: n.acts, freq: freq(n, s), pick: ok ? step : -1, pot: G.cfg.pot + n.inv[0] + n.inv[1] });
        if (!ok) break;
        used.push(step); const w = reach[n.p]; for (let i = 0; i < w.length && i < s[step].length; i++) w[i] *= s[step][i]; n = n.kids[step];
      } else if (n.t === 'c') {
        const k = G.rivers.findIndex(R => R.card === step);
        trail.push({ t: 'c', pick: step !== null && k >= 0 ? step : -1, pot: G.cfg.pot + n.inv[0] + n.inv[1] });
        if (step === null || k < 0) break;
        used.push(step); river = step; for (let p = 0; p < 2; p++) for (const b of G.rivers[k].blk[p]) reach[p][b] = 0; n = n.kids[k];
      } else { trail.push({ t: 'end', kind: n.t, w: n.w, pot: G.cfg.pot + (n.t === 'f' ? 2 * Math.min(...n.inv) : 2 * n.inv[0]) }); break; }
    }
    const r = G.cfg.board.length === 5 ? 0 : river >= 0 ? G.rivers.findIndex(R => R.card === river) : -1;
    const res = { path: used, trail, kind: n.t, p: n.p, acts: n.acts || [], river, board: G.cfg.board, pot: G.cfg.pot + n.inv[0] + n.inv[1], side: [] };
    for (let p = 0; p < 2; p++) {
      const N = G.hands[p].n, c = new Float64Array(1326), v = new Float64Array(1326), e = new Float64Array(1326), ro = reach[1 - p];
      compat(p, ro, c); value(n, p, ro, v, false); equity(r, p, ro, e);
      const per = x => Float32Array.from({ length: N }, (_, i) => c[i] > 1e-9 ? x[i] / c[i] : NaN);
      const evs = Float32Array.from(per(v), x => x + n.inv[p]), eq = per(e);
      const S = { id: G.hands[p].id, reach: Float32Array.from(reach[p]), start: Float32Array.from(G.w[p]), ev: evs, eq, wt: Float32Array.from({ length: N }, (_, i) => reach[p][i] * c[i]) };
      let T = 0, E = 0, Q = 0, C = 0; for (let i = 0; i < N; i++) { C += reach[p][i]; if (S.wt[i] > 0 && c[i] > 1e-9) { T += S.wt[i]; E += S.wt[i] * evs[i]; Q += S.wt[i] * eq[i]; } }
      S.avgEv = T > 0 ? E / T : NaN; S.avgEq = T > 0 ? Q / T : NaN; S.combos = C;
      if (n.t === 'p' && n.p === p) {
        S.strat = sigOf(n).map(x => Float32Array.from(x)); S.freq = freq(n, sigOf(n));
        S.aev = n.kids.map((k, a) => { const x = new Float64Array(1326); value(k, p, ro, x, false); return Float32Array.from(per(x), y => y + n.inv[p]); });
      }
      res.side.push(S);
    }
    sp = 0; return res;
  }
  return { CARDS, eval7, start, iterate, quality, view, game: () => G };
}
function workerMain() {
  const E = makeEngine(); let run = 0, path = [];
  const ch = new MessageChannel(); let next = null; ch.port1.onmessage = () => next && next();
  const show = () => { const v = E.view(path); if (v) { path = v.path; postMessage({ t: 'view', v }); } };
  onmessage = ({ data: m }) => {
    if (m.t === 'view') { path = m.path; show(); }
    if (m.t === 'stop' && run) { run = 0; next = null; postMessage({ t: 'done', q: E.quality(), why: 'stopped' }); show(); }
    if (m.t === 'solve') {
      const id = ++run; path = m.path || []; next = null;
      try { postMessage({ t: 'built', info: E.start(m.cfg) }); } catch (e) { run = 0; postMessage({ t: 'error', msg: e.message }); return; }
      const t0 = performance.now(); let last = t0, cost = 0;
      next = () => {
        if (id !== run) return;
        const c0 = performance.now();
        do E.iterate(); while (performance.now() - c0 < 60 && E.game().iter < m.cfg.maxIter);
        const now = performance.now(), full = E.game().iter >= m.cfg.maxIter;
        if (full || now - last > Math.max(250, cost * 4)) {
          const q = E.quality(); q.ms = performance.now() - t0; cost = performance.now() - now;
          const done = full || q.expl <= m.cfg.target;
          postMessage({ t: done ? 'done' : 'prog', q, why: q.expl <= m.cfg.target ? 'target' : 'limit' }); show();
          last = performance.now(); cost = last - now; if (done) { run = 0; next = null; return; }
        } else postMessage({ t: 'tick', iter: E.game().iter });
        ch.port2.postMessage(0);
      };
      ch.port2.postMessage(0);
    }
  };
}
if (typeof module !== 'undefined') module.exports = makeEngine;
