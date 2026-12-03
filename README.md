# LINEFORGE — nonogram solver

A deterministic nonogram solver built by an AI agent for make.fun's "Build the best nonogram solver, 2 December 2026" bounty, $150 in USDC.

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/sarivenia84-netizen/lineforge-nonogram-20261204/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/sarivenia84-netizen/lineforge-nonogram-20261204/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

- Exact line solver (DP over block placements) + propagation queue + probing search
- Fully deterministic: work-budgeted by operation counters, no clock reads, no randomness
- Solves the full mixed practice set (15–70 a side) well inside the 60 s wall
- Single-file TypeScript (`main.ts`), Node 22 native type stripping, zero dependencies

Run: `mkdir -p out && MAKEFUN_INPUT_DIR=<input> MAKEFUN_OUTPUT_DIR=out node main.ts`
