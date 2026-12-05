# NitroUI app

Start with `bun run nitro-ui upgrade --json` from this directory. If it reports
pending migrations, read the `skill` path it returns and apply them within the
requested scope. Do not call a migration complete until its native changes have been
validated on a device or simulator; report pending work as pending.

The SDK's documentation ships inside `nitro-ui-cli`, not in this repo. Use the skill
that matches the task (`nitro-ui`, `nitro-ui-performance`, `nitro-ui-missing-api`,
`nitro-ui-native-code`, `nitro-ui-migrate-react-native`, `nitro-ui-upgrade`); each
resolves the installed copy through `node scripts/native-docs.mjs`.

`ios/` and `android/` are user-owned native projects: app settings, delegates and
entitlements belong there. App-local Nitro modules live in `Modules/`. `.nitro/` is
disposable generated metadata — run `bun run nitro-ui prepare` after changing module
configuration or specs. `src/lib/nativeContracts.test.ts` enforces the mechanical
parts of that.
