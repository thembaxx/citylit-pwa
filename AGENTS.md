# citylit-pwa

- `node scripts/verify.mjs` is the evidence that the checks pass: it runs the same
  lint, format, test and build commands as CI and prints what it ran. Do not report a
  check as passing from anything else.
- Decisions a test cannot hold go in `docs/adr/` as short files; shape and size are
  enforced by `src/lib/docsContracts.test.ts`.
