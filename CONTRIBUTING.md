# Contributing to FairShare

Thanks for helping make bill splitting simpler for everyone!

## Workflow

1. Run `npm test` (requires Node.js 22+).
2. Keep `docs/src/solver.mjs` and `docs/src/codec.mjs` pure ES modules with zero runtime dependencies.
3. Preserve exact integer-cent accounting (`sum(balances) === 0`) and add regression tests in `test/fairshare.test.mjs`.
