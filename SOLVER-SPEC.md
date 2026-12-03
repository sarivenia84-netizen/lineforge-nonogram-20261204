# SOLVER-SPEC — main.ts nonogram solver (author every line of code yourself)

Implement the full solver in `main.ts` at this repository root, replacing the starter
entirely (delete its content via edit, then type the new program). TypeScript erasable
syntax only, Node 22, no imports except `node:fs`/`node:path`. No network, no clock
reads, no randomness (Math.random is forbidden — determinism is graded).

## I/O contract
- Input dir: `process.env.MAKEFUN_INPUT_DIR ?? '/input'`; output dir `MAKEFUN_OUTPUT_DIR ?? '/output'`.
- For each instance id (sorted dir listing of input): read `<in>/<id>/puzzle.txt`:
  line 1 = "width height", next `height` lines = row clues (space-separated ints, `0` = empty line),
  next `width` lines = column clues. Write `<out>/<id>/solution.txt` (create dirs): one line per row,
  exactly `width` chars of `#`/`.` + trailing newline.

## Algorithm (implement exactly this)
1. Parse clues; quick precompute per line (row or column) the min-start of each block
   (leftmost packing) and max-start (rightmost packing).
2. **Line solver**: function `solveLine(clue, line /* array of UNKNOWN/FILL/EMPTY */)`
   returns the intersection of all valid placements: for each cell, FILL if every placement
   fills it, EMPTY if none does, else UNKNOWN. Implement via dynamic programming over
   (block index, position) with memo, or the classic left/right overlap method — your choice,
   but it must be exact and fast.
3. **Propagation loop**: keep a queue of dirty lines; when a line solver changes a cell,
   mark the crossing line dirty. Repeat until fixpoint.
4. **Search**: if unresolved cells remain, pick the UNKNOWN cell with most constraint
   pressure (e.g. first cell adjacent to known cells / lowest line-solve slack), probe:
   branch A = FILL, branch B = EMPTY. For each branch run propagation on a COPY of the
   board; a branch whose propagation hits a contradiction (a line solver returns a line
   with no valid placement) is eliminated. If exactly one branch survives, commit it and
   continue propagation. If both survive, recurse depth-first on the smaller surviving
   branch first (commit branch A and search within it, undoing on failure).
5. **Determinism & budget**: NEVER read Date.now or process.hrtime for decisions.
   Use a global operation counter (increment on each line-solve call and each propagated
   cell change). Set a per-puzzle work cap of `1_500_000` line-solve calls and a shared
   budget: process instances in ascending (width*height) order; before each puzzle,
   if `opsUsed > (index+1) * 8_000_000`, skip search for that puzzle and fall back to the
   best grid found so far (propagation result; unresolved cells = EMPTY) — a partial grid
   scores 0 but a timeout scores 0 for ALL puzzles, so always finish within budget.
   In practice random 15–70 nonograms solve fully with propagation + shallow search.

## Files
- All code in `main.ts` (single file, plain functions, no classes needed).
- Keep it compact; the whole repository must stay under 1 MiB.

## Test (run these, fix until green)
- `mkdir -p out && MAKEFUN_INPUT_DIR=../nonogram-solver-01-run-20261202-kit/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts`
- Write a small throwaway verify script OUTSIDE the repo (in /tmp) reusing
  `../nonogram-solver-01-run-20261202-kit/program/scorer/checker/check.mjs`'s logic to confirm
  every practice instance i001..i010 earns points 1000 (clues satisfied). Report the result.
- Print per-instance timing information ONLY as counts of operations (not seconds).

Finally: `git add -A && git -c user.email=builder@local -c user.name=builder commit -m "nonogram solver: line DP + propagation + probing search"`.

Balas di akhir: SELESAI: <jumlah baris main.ts>, <hasil uji 10/10 atau detail gagal>.
