# citylit-pwa

- If `graphify-out/graph.json` exists and `graphify` is installed, run `graphify query "<question>"` before raw greps, and `graphify update .` after edits (`graphify-out/` churn is expected).
- On Windows hosts where `npx` is shadowed, run scripts via `npm run <script>` or `node_modules/.bin/*.cmd`.
- Automated checks (`npm run lint`, `npm run format:check`, `npm test`, `npm run build`) enforce TypeScript, React effect/a11y/Motion/budget lints, and CSS↔TS token contracts; never report a check as passing without running it.
- Keep architectural decisions that cannot be encoded in tests or lints as short files in `docs/adr/`.