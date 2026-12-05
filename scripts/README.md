# QA tooling

These scripts drive a real browser against a running server. Flags, defaults and
output formats live in `--help` on each script; this page only says which one to
reach for.

| Command               | Use                                                    |
| --------------------- | ------------------------------------------------------ |
| `pnpm qa:capture`     | contact sheet + `stats.json` at noon / dusk / night    |
| `pnpm qa:shots`       | contact sheet screenshots only                         |
| `pnpm qa:stats`       | renderer stats only                                    |
| `pnpm qa:renderers`   | WebGL vs WebGPU captures and console report            |
| `pnpm qa:performance` | idle main-thread cost and selection-to-mount latency   |
| `pnpm qa:offline`     | service-worker controlled reload while offline         |
| `pnpm qa:smoke`       | landmark search, deep links, dialog keyboard behaviour |

Requirements: a dev or preview server already running, and for the CDP-driven
captures a Chrome started with `--remote-debugging-port=9222`. Numbers come from
headless browsers — compare them against a previous run on the same machine and
browser build; they are not device certification.

For visual comparisons use `scripts/capture-visual-matrix.mjs` rather than the
contact-sheet capture: `readRenderTargetPixels()` returns an empty buffer in some
headless Chrome builds, so those thumbnails come out blank while the composited
canvas renders correctly.
