---
name: nitro-ui-upgrade
description: Check and apply NitroUI native project migrations after an SDK upgrade in this app.
---

Run `bun run nitro-ui upgrade --json` from apps/native. Read the `skill` path it returns
inside the installed CLI and follow it for pending migrations: the installed
instructions upgrade with the SDK, so they are the current ones.
