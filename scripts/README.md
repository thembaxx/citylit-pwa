# QA tooling

The commands are the `qa:*` scripts in `package.json`: `pnpm run` lists them, and
`--help` on each script prints its flags, defaults and output format. This page only
records what the scripts cannot say about themselves.

Requirements: a dev or preview server already running, and for the CDP-driven
captures a Chrome started with `--remote-debugging-port=9222`. Numbers come from
headless browsers — compare them against a previous run on the same machine and
browser build; they are not device certification.

For visual comparisons use `scripts/capture-visual-matrix.mjs` rather than the
contact-sheet capture: `readRenderTargetPixels()` returns an empty buffer in some
headless Chrome builds, so those thumbnails come out blank while the composited
canvas renders correctly.
