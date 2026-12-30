/**
 * Classification ledger for every agent-facing text file in the repo.
 *
 * The ledger exists so "is this sentence worth its context?" is answerable by a
 * test instead of by re-reading the docs: every claim is either deleted as a
 * restatement of code, pointed at the executable thing that enforces it, or
 * kept as judgement with a byte budget. `scripts/audit-agent-text.mjs` prints
 * the table; `agentTextInventory.test.ts` makes drift fail.
 */

export type ClaimClassification = 'restates-code' | 'mechanically-enforceable' | 'judgment';

export type AgentTextKind =
  | 'root-instructions'
  | 'skill'
  | 'architecture-doc'
  | 'spec'
  | 'adr'
  | 'qa-checklist'
  | 'tooling-doc'
  | 'plugin-rule'
  | 'user-readme';

export interface AgentTextClaim {
  /** A heading that exists in the file, or "*" for the whole file. */
  readonly section: string;
  readonly classification: ClaimClassification;
  /** Repo path that mechanically enforces the claim, when it can. */
  readonly enforcedBy?: string;
  /** Text that must no longer appear because the claim was deleted. */
  readonly removedMarker?: string;
  readonly note?: string;
}

export interface AgentTextFile {
  readonly path: string;
  readonly kind: AgentTextKind;
  /** Ratchet: a doc may shrink freely; growth edits the ledger deliberately. */
  readonly budgetBytes: number;
  readonly claimUnit: 'bullet' | 'section';
  readonly claims: readonly AgentTextClaim[];
}

const SKILLS = [
  'nitro-ui',
  'nitro-ui-migrate-react-native',
  'nitro-ui-missing-api',
  'nitro-ui-native-code',
  'nitro-ui-performance',
  'nitro-ui-upgrade',
] as const;

const skillEntries: AgentTextFile[] = SKILLS.map((name) => ({
  path: `apps/native/.agents/skills/${name}/SKILL.md`,
  kind: 'skill',
  budgetBytes: 900,
  claimUnit: 'bullet',
  claims: [
    {
      section: '*',
      classification: 'mechanically-enforceable',
      enforcedBy: 'src/lib/nativeContracts.test.ts',
      note: 'frontmatter name/description, lookup command and installed-skill resolution',
    },
    {
      section: '*',
      classification: 'judgment',
      note: 'the description, which decides which task selects this skill',
    },
  ],
}));

export const AGENT_TEXT_SURFACE: readonly AgentTextFile[] = [
  {
    path: 'AGENTS.md',
    kind: 'root-instructions',
    budgetBytes: 400,
    claimUnit: 'bullet',
    claims: [
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'scripts/verify.mjs',
        note: 'the check list is the script and CI step, not prose',
      },
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/docsContracts.test.ts',
        note: 'ADR shape and size, so the pointer cannot rot',
      },
    ],
  },
  {
    path: 'apps/native/AGENTS.md',
    kind: 'root-instructions',
    budgetBytes: 1000,
    claimUnit: 'bullet',
    claims: [
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/nativeContracts.test.ts',
        note: 'skill names, resolver scripts, .nitro ignore and Modules workspace',
      },
      {
        section: '*',
        classification: 'judgment',
        note: 'do not call a migration done until it is validated on a device or simulator',
      },
      {
        section: '*',
        classification: 'judgment',
        note: 'ios/ and android/ are user-owned native projects',
      },
    ],
  },
  ...skillEntries,
  {
    path: 'apps/native/README.md',
    kind: 'tooling-doc',
    budgetBytes: 1200,
    claimUnit: 'section',
    claims: [
      {
        section: '## Commands',
        classification: 'mechanically-enforceable',
        enforcedBy: 'apps/native/package.json',
        note: 'bun run scripts named here must exist',
      },
      {
        section: '*',
        classification: 'judgment',
        note: 'host requirements and the web-vs-native scope split',
      },
    ],
  },
  {
    path: 'docs/LANDMARK-RESEARCH.md',
    kind: 'spec',
    budgetBytes: 61_000,
    claimUnit: 'section',
    claims: [
      {
        section: '## 1. The authoring contract',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/albedoAudit.ts',
        note: 'ALBEDO_CONTRACT and its guards replaced the copied renderer numbers',
      },
      {
        section: '## 3. Per-landmark specs',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/data/landmarkPalette.ts',
        note: 'typed palettes ratcheted by adoption; sillhouette form guidance stays judgement',
      },
      {
        section: '## 2. Cross-cutting fixes worth doing once',
        classification: 'judgment',
      },
      {
        section: '## 4. Priority matrix',
        classification: 'judgment',
      },
      {
        section: '## 5. Source & licence appendix',
        classification: 'judgment',
        note: 'provenance, not instructions',
      },
    ],
  },
  {
    path: 'docs/LANDMARK_ART_DIRECTION.md',
    kind: 'spec',
    budgetBytes: 48_000,
    claimUnit: 'section',
    claims: [
      {
        section: '## Table Mountain',
        classification: 'judgment',
        note: 'per-landmark visual-form reference; 43 landmarks share this unit',
      },
      {
        section: '## Sources & limits',
        classification: 'judgment',
        note: 'provenance, not instructions',
      },
      {
        section: '## Top 10 highest-impact changes',
        classification: 'judgment',
      },
    ],
  },
  {
    path: 'docs/WEBGPU_AND_QUALITY.md',
    kind: 'architecture-doc',
    budgetBytes: 2200,
    claimUnit: 'section',
    claims: [
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/qualityBenchmark.ts',
        note: 'warm-up/sample/threshold numbers now live in DEFAULT_BENCHMARK_CONFIG',
      },
      {
        section: '*',
        classification: 'judgment',
        note: 'WebGL is the fidelity reference; do not regress it for WebGPU parity',
      },
      {
        section: '*',
        classification: 'judgment',
        note: 'explicit quality settings override measurement; software renderers stay low',
      },
    ],
  },
  {
    path: 'docs/THREERT.md',
    kind: 'architecture-doc',
    budgetBytes: 1800,
    claimUnit: 'section',
    claims: [
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/docsContracts.test.ts',
        note: 'host type name and threert:// contract are cross-checked against the code',
      },
      {
        section: '## The one rule that is not in the type',
        classification: 'judgment',
        note: 'keep the scene graph identical across renderers',
      },
      {
        section: '## Attribution',
        classification: 'judgment',
        note: 'licence obligations',
      },
    ],
  },
  {
    path: 'docs/SCRIPTC_PLAN.md',
    kind: 'architecture-doc',
    budgetBytes: 14_500,
    claimUnit: 'section',
    claims: [
      {
        section: '## Verdict',
        classification: 'judgment',
        note: 'scriptc is a spike behind gates, not a migration of the PWA build',
      },
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/docsContracts.test.ts',
        note: 'link, path and command references in this file are checked by the docs contracts',
      },
    ],
  },
  {
    path: 'docs/qa-mobile.md',
    kind: 'qa-checklist',
    budgetBytes: 3000,
    claimUnit: 'bullet',
    claims: [
      {
        section: '*',
        classification: 'judgment',
        note: 'needs real touch hardware, PWA lifecycle and renderer tiers',
      },
    ],
  },
  {
    path: 'docs/adr/0001-banner-auto-dismiss.md',
    kind: 'adr',
    budgetBytes: 3000,
    claimUnit: 'section',
    claims: [
      {
        section: '## Decision',
        classification: 'judgment',
        note: 'the identity-carrying banner shape; the lint rules that forced it are executable',
      },
    ],
  },
  {
    path: 'docs/adr/0002-scriptc-adoption.md',
    kind: 'adr',
    budgetBytes: 3200,
    claimUnit: 'section',
    claims: [
      {
        section: '## Decision',
        classification: 'judgment',
        note: 'adopted server and tools behind the coverage ledger; physics spike not integrated',
      },
    ],
  },
  {
    path: 'docs/adr/0003-rust-wasm-branch.md',
    kind: 'adr',
    budgetBytes: 3200,
    claimUnit: 'section',
    claims: [
      {
        section: '## Decision',
        classification: 'judgment',
        note: 'targeted Rust/Wasm kernels behind JS fallback and benchmark gate on a separate Vercel branch',
      },
    ],
  },
  {
    path: 'docs/adr/0004-blood-wasm-kernels.md',
    kind: 'adr',
    budgetBytes: 2800,
    claimUnit: 'section',
    claims: [
      {
        section: '## Decision',
        classification: 'judgment',
        note: 'Blood v0.0.25 wasm compute kernel port alongside existing TS/Three.js PWA and Rust default',
      },
    ],
  },
  {
    path: 'docs/adr/0005-async-shader-warmup.md',
    kind: 'adr',
    budgetBytes: 3200,
    claimUnit: 'section',
    claims: [
      {
        section: '## Decision',
        classification: 'judgment',
        note: 'async shader warmup against the composer target with cutaway clipping and idle-only thumbnail fill',
      },
    ],
  },
  {
    path: 'docs/adr/0006-env-hdr-and-texture-uploads.md',
    kind: 'adr',
    budgetBytes: 3200,
    claimUnit: 'section',
    claims: [
      {
        section: '## Decision',
        classification: 'judgment',
        note: 'hashed downsampled sky HDR decoded in a worker, pre-uploaded textures, raw RGBA cache, WebGPU shadow caveat',
      },
    ],
  },
  {
    path: 'scripts/README.md',
    kind: 'tooling-doc',
    budgetBytes: 900,
    claimUnit: 'bullet',
    claims: [
      {
        section: '*',
        classification: 'restates-code',
        removedMarker: '`pnpm qa:capture`',
        note: 'the per-command table duplicated package.json; commands are now discovered',
      },
      {
        section: '*',
        classification: 'judgment',
        note: 'CDP port requirement, same-machine comparison caveat, headless readRenderTargetPixels caveat',
      },
    ],
  },
  {
    path: 'tools/forma/README.md',
    kind: 'tooling-doc',
    budgetBytes: 2400,
    claimUnit: 'section',
    claims: [
      {
        section: '## Commands',
        classification: 'mechanically-enforceable',
        enforcedBy: 'package.json',
        note: 'assets:gemsbok and assets:spec are package scripts',
      },
      {
        section: '## What it is not good for (measured, not guessed)',
        classification: 'judgment',
        note: 'an asset ships only when it beats the procedural build',
      },
      {
        section: '## Gotchas',
        classification: 'judgment',
      },
    ],
  },
  {
    path: 'tools/gis/README.md',
    kind: 'tooling-doc',
    budgetBytes: 2000,
    claimUnit: 'section',
    claims: [
      {
        section: '## Install (portable Blender)',
        classification: 'judgment',
        note: 'authoring-time only; no runtime dependency',
      },
      {
        section: '## Chain',
        classification: 'judgment',
        note: 'footprint + DEM authoring handoff; wire only if it beats the procedural build',
      },
    ],
  },
  {
    path: 'README.md',
    kind: 'user-readme',
    budgetBytes: 8500,
    claimUnit: 'section',
    claims: [
      {
        section: '## Develop and build',
        classification: 'mechanically-enforceable',
        enforcedBy: 'package.json',
        note: 'every pnpm command named here must exist',
      },
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/docsContracts.test.ts',
        note: 'rendering claims (shadows, fog, tone mapping, SW generation, OSM cache) are pinned',
      },
      {
        section: '## Notes',
        classification: 'judgment',
        note: 'user-facing product behaviour, not agent instructions',
      },
    ],
  },
  {
    path: '.opencode/plugins/graphify.js',
    kind: 'plugin-rule',
    budgetBytes: 6000,
    claimUnit: 'bullet',
    claims: [
      {
        section: '*',
        classification: 'mechanically-enforceable',
        enforcedBy: 'src/lib/pluginContracts.test.ts',
        note: 'reminder must stay free of backticks, $(...) and &&',
      },
      {
        section: '*',
        classification: 'judgment',
        note: 'when to suggest graphify query instead of grepping',
      },
    ],
  },
];

export function claimCounts(file: AgentTextFile): Record<ClaimClassification, number> {
  const counts: Record<ClaimClassification, number> = {
    'restates-code': 0,
    'mechanically-enforceable': 0,
    judgment: 0,
  };
  for (const claim of file.claims) counts[claim.classification] += 1;
  return counts;
}
