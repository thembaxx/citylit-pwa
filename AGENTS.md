# citylit-pwa

Run `pnpm verify` before reporting checks pass: it runs lint, format, test and
build with the same commands as CI and prints what it ran. Decisions a test cannot
hold go in `docs/adr/`; `src/lib/docsContracts.test.ts` enforces their shape.
