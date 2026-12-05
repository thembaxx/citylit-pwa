# NitroUI app

Start with `bun run nitro-ui upgrade --json` from this directory. If it reports pending
migrations, read the `skill` path it returns and apply them within the requested scope;
report pending work rather than marking it done, and do not call a migration complete
until its native changes have been validated on a device or simulator.

The SDK's documentation ships inside `nitro-ui-cli`, not in this repo. Use the skill
that matches the task: `nitro-ui` (find package docs), `nitro-ui-performance`,
`nitro-ui-missing-api`, `nitro-ui-native-code`, `nitro-ui-migrate-react-native`,
`nitro-ui-upgrade`. Each one runs `node scripts/native-docs.mjs` (from the repo root)
to resolve the installed copy.

`ios/` and `android/` are user-owned native projects: app settings, delegates and
entitlements belong there. App-local Nitro modules live in `Modules/` (spec, Swift and
Kotlin implementation, build manifest). `.nitro/` is disposable generated metadata —
never edit it, and run `bun run nitro-ui prepare` after changing module configuration
or specs. `src/lib/nativeContracts.test.ts` enforces the parts of that which a test can.
