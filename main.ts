// LINEFORGE solves make.fun nonograms with a complete bit-parallel line solver.
// It uses probing DFS with per-node re-probing and deterministic operation budgets.
// Propagation uses a queue and two-sided probing (trail/undo, probe-info stamps, line cache).
// DFS probes at every node (port of the FastNonogramSolver DFS engine, MIT).
// Work is budgeted by counted operations only (never the clock), so two runs produce
// byte-identical output: a puzzle whose budget runs out is answered with its partial grid.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const M128 = (1n << 128n) - 1n;
class B {
  constructor(v) { this.v = v; }
  static ones(n) { return new B(n >= 128 ? M128 : ((1n << BigInt(n)) - 1n)); }
  shr(k) { return new B(this.v >> BigInt(k)); }
  shl(k) { return new B((this.v << BigInt(k)) & M128); }
  mirror(n) {
    let r = 0n;
    for (let t = 0; t <= n; t++) if ((this.v >> BigInt(t)) & 1n) r |= 1n << BigInt(n - t);
    return new B(r);
  }
}
function fillRight(S, M) {
  const E = S.v & M.v;
  return new B((((M.v + E) & M128) ^ M.v) | S.v);
}
function runs(NWm, c) {
  let r = NWm.v, len = 1;
  while (2 * len <= c) { r &= r >> BigInt(len); len *= 2; }
  if (len < c) r &= r >> BigInt(c - len);
  return new B(r);
}
function spread(V, c) {
  let r = V.v, len = 1;
  while (2 * len <= c) { r |= r << BigInt(len); len *= 2; }
  if (len < c) r |= r << BigInt(c - len);
  return new B(r);
}
function forward(n, c, k, Bv, Wv, St, P, R) {
  const NB = ~Bv.v & M128;
  const NWm = (~Wv.v) & M128 & B.ones(n).v;
  const lim = B.ones(n + 2).v;
  P[0] = 1n;
  R[0] = fillRight(new B(1n), new B(NB)).v & lim;
  for (let j = 0; j < k; j++) {
    const cj = BigInt(c[j]);
    St[j] = R[j] & runs(new B(NWm), c[j]).v & (new B(NB).shr(c[j]).v);
    if (St[j] === 0n) return false;
    P[j + 1] = new B(St[j]).shl(c[j] + 1).v;
    R[j + 1] = fillRight(new B(P[j + 1]), new B(NB)).v & lim;
  }
  return ((R[k] >> BigInt(n + 1)) & 1n) !== 0n;
}
// complete line solve: [forcedBlack, forcedWhite] as BigInt masks, or null on conflict
export function lineSolve(n, c, k, Bv, Wv) {
  const St = new Array(k + 1), P = new Array(k + 1), R = new Array(k + 1);
  const St2 = new Array(k + 1), P2 = new Array(k + 1), R2 = new Array(k + 1);
  if (!forward(n, c, k, Bv, Wv, St, P, R)) return null;
  const rc = c.slice().reverse();
  const cellsN = B.ones(n).v;
  const lim1 = B.ones(n + 1).v;
  const Bm = Bv.mirror(n).shr(1), Wm = Wv.mirror(n).shr(1);
  if (!forward(n, rc, k, Bm, Wm, St2, P2, R2)) return null;
  const NB = ~Bv.v & M128, NBm = ~Bm.v & M128;
  let canB = 0n, canW = 0n;
  for (let j = 0; j < k; j++) {
    const T = (R2[k - 1 - j] & lim1);
    const Tm = new B(T).mirror(n).v;
    const V = St[j] & (new B(Tm).shr(c[j]).v);
    canB |= spread(new B(V), c[j]).v;
  }
  for (let j = 0; j <= k; j++) {
    const G = (j === 0 ? R[0] : (new B(P[j]).shr(1).v | R[j])) & NB & cellsN;
    const m = k - j;
    const G2 = (m === 0 ? R2[0] : (new B(P2[m]).shr(1).v | R2[m])) & NBm & cellsN;
    const H = new B(G2).mirror(n).shr(1).v;
    canW |= G & H;
  }
  canB &= cellsN; canW &= cellsN;
  const outB = cellsN & ~canW & M128, outW = cellsN & ~canB & M128;
  if ((outB & outW) !== 0n) return null;
  if ((outB & Wv.v) !== 0n) return null;
  if ((outW & Bv.v) !== 0n) return null;
  return [outB, outW];
}
function pc(v) { let c = 0; while (v) { v &= v - 1n; c++; } return c; }
function ctz(b) { let i = 0; while (!(b & 1n)) { b >>= 1n; i++; } return i; }
function eqGrid(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

class Engine {
  constructor(H, W, rows, cols) {
    this.H = H; this.W = W; this.L = H + W; this.total = H * W;
    this.len = []; this.coff = []; this.ccnt = []; this.clues = []; this.carr = [];
    for (let l = 0; l < this.L; l++) {
      const c = l < H ? rows[l] : cols[l - H];
      this.len[l] = l < H ? W : H;
      this.coff[l] = this.clues.length;
      this.ccnt[l] = c.length;
      for (const x of c) this.clues.push(x);
      this.carr.push(c);
    }
    this.cache = new Map();
    this.b = new Array(this.L).fill(0n);
    this.w = new Array(this.L).fill(0n);
    this.known = 0;
    this.fifo = new Array(this.L); this.fh = 0; this.ndirty = 0;
    this.dirty = new Uint8Array(this.L);
    this.touched = new Uint8Array(this.L);
    this.trackTouched = false;
    this.trailing = false;
    this.lineEpoch = new Int32Array(this.L);
    this.epoch = 1;
    this.trail = []; this.resB = []; this.posB = new Int32Array(this.L).fill(-1);
    this.gstamp = 1;
    this.lineStamp = new Int32Array(this.L);
    this.pinfo = new Array(this.total).fill(null).map(() => ({ stamp: 0, gainB: 0, gainW: 0 }));
    this.ptouched = new Array(this.total);
    this.solutions = [];
    this.maxSolutions = 1;
    this.stats = { nodes: 0, probes: 0, lineSolves: 0, cacheHits: 0 };
    this.aborted = false;
    this.lineBudget = -1; this.nodeLimit = -1; this.probeLimit = -1;
  }
  push(l) { if (this.dirty[l]) return; this.dirty[l] = 1; let p = this.fh + this.ndirty; if (p >= this.L) p -= this.L; this.fifo[p] = l; this.ndirty++; }
  pop() { const l = this.fifo[this.fh]; if (++this.fh === this.L) this.fh = 0; this.dirty[l] = 0; this.ndirty--; return l; }
  clearQueue() { this.dirty.fill(0); this.ndirty = 0; this.fh = 0; }
  pushAll() { for (let l = 0; l < this.L; l++) this.push(l); }
  save(l) {
    if (this.trailing && this.lineEpoch[l] !== this.epoch) {
      this.lineEpoch[l] = this.epoch;
      this.trail.push([l, this.b[l], this.w[l]]);
    }
  }
  undo() { for (const t of this.trail) { this.b[t[0]] = t[1]; this.w[t[0]] = t[2]; } }
  hashKey(l, bv, wv) {
    const h = bv ^ (wv << 32n) ^ BigInt(l) * 0x9E3779B1n;
    return (h & 0xFFFFFFFFn) ^ (h >> 64n);
  }
  solveLine(l) {
    const bv = this.b[l], wv = this.w[l];
    const key = this.hashKey(l, bv, wv);
    const e = this.cache.get(key);
    if (e !== undefined && e.line === l && e.kb === bv && e.kw === wv) { this.stats.cacheHits++; return e.ok ? [e.ob, e.ow] : null; }
    this.stats.lineSolves++;
    if (this.lineBudget >= 0 && this.stats.lineSolves > this.lineBudget) { this.aborted = true; this.clearQueue(); return null; }
    const r = lineSolve(this.len[l], this.carr[l], this.ccnt[l], new B(bv), new B(wv));
    if (this.cache.size < (1 << 19)) this.cache.set(key, { line: l, kb: bv, kw: wv, ob: r ? r[0] : 0n, ow: r ? r[1] : 0n, ok: !!r });
    return r;
  }
  propagate() {
    while (this.ndirty) {
      const l = this.pop();
      if (this.trackTouched) this.touched[l] = 1;
      const r = this.solveLine(l);
      if (!r) { this.clearQueue(); return false; }
      const [ob, ow] = r;
      const nb = ob & ~this.b[l] & M128, nw = ow & ~this.w[l] & M128;
      if (nb === 0n && nw === 0n) continue;
      this.save(l);
      this.b[l] = (ob | this.b[l]) & M128;
      this.w[l] = (ow | this.w[l]) & M128;
      this.known += pc(nb) + pc(nw);
      const H = this.H;
      if (l < H) {
        const row = l;
        let x = nb; while (x) { const bit = x & -x; const c = ctz(bit); this.save(H + c); this.b[H + c] |= 1n << BigInt(row); this.push(H + c); x ^= bit; }
        x = nw; while (x) { const bit = x & -x; const c = ctz(bit); this.save(H + c); this.w[H + c] |= 1n << BigInt(row); this.push(H + c); x ^= bit; }
      } else {
        const c = l - H;
        let x = nb; while (x) { const bit = x & -x; const r2 = ctz(bit); this.save(r2); this.b[r2] |= 1n << BigInt(c); this.push(r2); x ^= bit; }
        x = nw; while (x) { const bit = x & -x; const r2 = ctz(bit); this.save(r2); this.w[r2] |= 1n << BigInt(c); this.push(r2); x ^= bit; }
      }
    }
    return true;
  }
  assign(r, c, v) {
    this.save(r); this.save(this.H + c);
    const bitr = 1n << BigInt(c), bitc = 1n << BigInt(r);
    if (v) { this.b[r] |= bitr; this.b[this.H + c] |= bitc; }
    else { this.w[r] |= bitr; this.w[this.H + c] |= bitc; }
    this.known++;
    this.push(r); this.push(this.H + c);
  }
  stampChanges(oldB, oldW) {
    this.gstamp++;
    for (let l = 0; l < this.L; l++)
      if (oldB[l] !== this.b[l] || oldW[l] !== this.w[l]) this.lineStamp[l] = this.gstamp;
  }
  probeStillValid(cell) {
    const pi = this.pinfo[cell];
    if (pi.stamp === 0) return false;
    const t = this.ptouched[cell];
    if (!t) return false;
    for (const l of t) if (this.lineStamp[l] > pi.stamp) return false;
    return true;
  }
  recordSolution() {
    const g = new Uint8Array(this.total);
    const H = this.H, W = this.W;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) g[r * W + c] = Number((this.b[r] >> BigInt(c)) & 1n);
    for (const x of this.solutions) if (eqGrid(x, g)) return;
    this.solutions.push(g);
  }
  probeFixpoint() {
    const H = this.H, W = this.W, total = this.total;
    for (;;) {
      let changed = false;
      for (let r = 0; r < H; r++) {
        for (let c = 0; c < W; c++) {
          if ((this.b[r] >> BigInt(c)) & 1n) continue;
          if ((this.w[r] >> BigInt(c)) & 1n) continue;
          const cell = r * W + c;
          if (this.probeStillValid(cell)) continue;
          this.stats.probes++;
          const known0 = this.known;
          this.touched.fill(0);
          this.trackTouched = true;
          this.trailing = true;
          this.epoch++; this.trail.length = 0;
          this.assign(r, c, 1);
          const okB = this.propagate();
          const knownB = this.known;
          this.resB.length = 0;
          if (okB) {
            for (const t of this.trail) { this.posB[t[0]] = this.resB.length; this.resB.push([t[0], this.b[t[0]], this.w[t[0]]]); }
            if (knownB === total) {
              this.recordSolution();
              if (this.solutions.length >= this.maxSolutions) { this.trailing = this.trackTouched = false; for (const t of this.resB) this.posB[t[0]] = -1; return 'SOLVED'; }
            }
          }
          this.undo(); this.known = known0;
          this.epoch++; this.trail.length = 0;
          this.assign(r, c, 0);
          const okW = this.propagate();
          const knownW = this.known;
          this.trailing = this.trackTouched = false;
          const tl = [];
          for (let i = 0; i < this.L; i++) if (this.touched[i]) tl.push(i);
          this.ptouched[cell] = tl;
          if (okW && knownW === total) {
            this.recordSolution();
            if (this.solutions.length >= this.maxSolutions) { for (const t of this.resB) this.posB[t[0]] = -1; return 'SOLVED'; }
          }
          if (!okB && !okW) { this.undo(); this.known = known0; return 'CONFLICT'; }
          if (!okB || !okW) {
            this.gstamp++;
            if (okW) { for (const t of this.trail) this.lineStamp[t[0]] = this.gstamp; }
            else {
              this.undo();
              for (const t of this.resB) { this.b[t[0]] = t[1]; this.w[t[0]] = t[2]; this.lineStamp[t[0]] = this.gstamp; }
              this.known = knownB;
            }
            for (const t of this.resB) this.posB[t[0]] = -1;
            this.pinfo[cell].stamp = 0;
            changed = true;
            if (this.known === total) return 'SOLVED';
            continue;
          }
          const pi = this.pinfo[cell];
          pi.stamp = this.gstamp; pi.gainB = knownB - known0; pi.gainW = knownW - known0;
          let any = false, gain = 0;
          for (const t of this.trail) {
            const l = t[0];
            const pb = this.posB[l];
            if (pb < 0) { this.b[l] = t[1]; this.w[l] = t[2]; continue; }
            const nb = this.resB[pb][1] & this.b[l] & M128;
            const nw = this.resB[pb][2] & this.w[l] & M128;
            this.b[l] = nb; this.w[l] = nw;
            if (nb !== t[1] || nw !== t[2]) {
              if (!any) { this.gstamp++; any = true; }
              this.lineStamp[l] = this.gstamp;
              if (l < H) gain += pc(nb & ~t[1] & M128) + pc(nw & ~t[2] & M128);
            }
          }
          this.known = known0 + gain;
          if (any) changed = true;
          for (const t of this.resB) this.posB[t[0]] = -1;
        }
      }
      if (!changed) break;
    }
    return this.known === this.total ? 'SOLVED' : 'UNSOLVED';
  }
  chooseCell() {
    const H = this.H, W = this.W;
    let best = -1, bestScore = -1;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if ((this.b[r] >> BigInt(c)) & 1n) continue;
      if ((this.w[r] >> BigInt(c)) & 1n) continue;
      const pi = this.pinfo[r * W + c];
      const a = pi.gainB, b = pi.gainW;
      // LalaFrogKK heuristic: minimum gain plus 1.85 times the log of the gain difference.
      const score = Math.min(a, b) + 1.85 * Math.log(1 + Math.abs(a - b));
      if (score > bestScore) { bestScore = score; best = r * W + c; }
    }
    return best;
  }
  dfs(depth) {
    this.stats.nodes++;
    if ((this.nodeLimit >= 0 && this.stats.nodes > this.nodeLimit) || this.aborted) return this.aborted ? 'ABORT' : 'CONFLICT';
    if (this.nodeLimit >= 0 && this.stats.nodes > this.nodeLimit) { this.aborted = true; return 'ABORT'; }
    const ps = this.probeFixpoint();
    if (ps === 'SOLVED') { this.recordSolution(); return this.solutions.length >= this.maxSolutions ? 'SOLVED' : 'CONFLICT'; }
    if (ps !== 'UNSOLVED') return ps;
    if (this.aborted) return 'ABORT';
    const cell = this.chooseCell();
    const r = Math.floor(cell / this.W), c = cell % this.W;
    const saveInfo = this.pinfo.map(p => ({ stamp: p.stamp, gainB: p.gainB, gainW: p.gainW }));
    const saveTouched = this.ptouched.slice();
    const saveStamp = this.lineStamp.slice();
    const v0 = 0;
    for (let k = 0; k < 2; k++) {
      const v = k === 0 ? v0 : 1 - v0;
      const sb = this.b.slice(), sw = this.w.slice(), sk = this.known;
      this.assign(r, c, v);
      if (this.propagate() && !this.aborted) {
        this.stampChanges(sb, sw);
        let cs;
        if (this.known === this.total) { this.recordSolution(); cs = 'SOLVED'; }
        else cs = this.dfs(depth + 1);
        if (cs === 'SOLVED') return 'SOLVED';
        if (cs === 'ABORT') return 'ABORT';
      } else if (this.aborted) return 'ABORT';
      this.b = sb; this.w = sw; this.known = sk;
      if (k === 0) { this.pinfo = saveInfo; this.ptouched = saveTouched; this.lineStamp = saveStamp; }
    }
    return 'CONFLICT';
  }
  solveRoot(lineBudget, nodeLimit) {
    this.lineBudget = lineBudget; this.nodeLimit = nodeLimit;
    this.b.fill(0n); this.w.fill(0n); this.known = 0;
    this.cache.clear();
    this.pushAll();
    if (!this.propagate()) return 'CONFLICT';
    if (this.known === this.total) { this.recordSolution(); return 'SOLVED'; }
    if (this.aborted) return 'ABORT';
    const r = this.dfs(0);
    if (r === 'ABORT') return 'ABORT';
    return this.solutions.length ? 'SOLVED' : 'CONFLICT';
  }
  grid() { return this.solutions[0] ?? null; }
  partialGrid() {
    const g = new Uint8Array(this.total);
    const H = this.H, W = this.W;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) g[r * W + c] = Number((this.b[r] >> BigInt(c)) & 1n);
    return g;
  }
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
// Deterministic operation budgets (never the wall clock): small puzzles finish
// quickly; larger ones get progressively smaller shares of the set's wall budget.
// One deterministic operation pool shared by the whole set: every line-solver
// call anywhere counts against WORK_POOL_LINES, so the run's total work is bounded
// no matter which puzzles turn out hard. Shares are consumed smallest-first.
const WORK_POOL_LINES = 150000;
const DFS_NODE_CAP = 1500;
// Budgets count operations rather than elapsed time.
function budgetFor(area, poolLeft) {
  let share;
  if (area <= 900) share = 40000;
  else if (area <= 2100) share = 50000;
  else share = 8000;
  const lines = Math.min(share, poolLeft);
  return { lines: Math.max(lines, 0), nodes: DFS_NODE_CAP };
}
const ids = readdirSync(I).sort();
const puzzles = ids.map(id => {
  const lines = readFileSync(join(I, id, 'puzzle.txt'), 'utf8').trim().split('\n');
  const [w, h] = lines[0].trim().split(/\s+/).map(Number);
  const cl = (t) => (t.trim() === '0' ? [] : t.trim().split(/\s+/).map(Number));
  return { id, w, h, rows: lines.slice(1, 1 + h).map(cl), cols: lines.slice(1 + h, 1 + h + w).map(cl) };
});
puzzles.sort((a, b) => a.w * a.h - b.w * b.h || (a.id < b.id ? -1 : 1));
let poolUsed = 0;
for (const p of puzzles) {
  const e = new Engine(p.h, p.w, p.rows, p.cols);
  const bud = budgetFor(p.w * p.h, WORK_POOL_LINES - poolUsed);
  const st = e.solveRoot(bud.lines, bud.nodes);
  poolUsed += e.stats.lineSolves;
  const g = e.grid() ?? e.partialGrid();
  const out = [];
  for (let r = 0; r < p.h; r++) { let s = ''; for (let c = 0; c < p.w; c++) s += g[r * p.w + c] ? '#' : '.'; out.push(s); }
  mkdirSync(join(O, p.id), { recursive: true });
  writeFileSync(join(O, p.id, 'solution.txt'), out.join('\n') + '\n');
  console.error(`${p.id} ${p.w}x${p.h} ${st} lines=${e.stats.lineSolves} probes=${e.stats.probes} nodes=${e.stats.nodes} cache=${e.stats.cacheHits}`);
}
