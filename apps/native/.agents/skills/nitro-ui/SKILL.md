---
name: nitro-ui
description: Find and use the NitroUI SDK package docs when building features or configuring builds in a NitroUI app.
---

Run `node scripts/native-docs.mjs --index` from this directory and read the
`package-docs.md` it prints; it indexes the SDK packages, including optional ones.

Before using a package API, read its `README.md` next to the resolved package manifest.
For packages the app declares, `require.resolve("<package>/package.json")` from apps/native
is enough; for SDK-provided packages, use `createRequire` on the CLI manifest. For a
package neither has installed, use the versioned npm link in the index.
