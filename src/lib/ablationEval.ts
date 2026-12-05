export type AblationCondition = 'A_FULL' | 'B_DOMAIN_ONLY' | 'C_MINIMAL_ROOT';

export interface PruneRule {
  readonly baselineCondition: AblationCondition;
  readonly minMedianUplift: number;
  readonly requireZeroProbeFailures: boolean;
}

export const PRE_REGISTERED_PRUNE_RULE: PruneRule = {
  baselineCondition: 'C_MINIMAL_ROOT',
  minMedianUplift: 2.0,
  requireZeroProbeFailures: true,
};

export const CANDIDATE_TEXT_FILES: Record<AblationCondition, readonly string[]> = {
  A_FULL: [
    'AGENTS.md',
    'apps/native/AGENTS.md',
    'apps/native/.agents/skills/nitro-ui/SKILL.md',
    'apps/native/.agents/skills/nitro-ui-migrate-react-native/SKILL.md',
    'apps/native/.agents/skills/nitro-ui-missing-api/SKILL.md',
    'apps/native/.agents/skills/nitro-ui-native-code/SKILL.md',
    'apps/native/.agents/skills/nitro-ui-performance/SKILL.md',
    'apps/native/.agents/skills/nitro-ui-upgrade/SKILL.md',
    'docs/LANDMARK-RESEARCH.md',
    'docs/LANDMARK_ART_DIRECTION.md',
    'docs/WEBGPU_AND_QUALITY.md',
    'docs/THREERT.md',
    'docs/qa-mobile.md',
    'docs/adr/0001-banner-auto-dismiss.md',
  ],
  B_DOMAIN_ONLY: [
    'docs/LANDMARK-RESEARCH.md',
    'docs/LANDMARK_ART_DIRECTION.md',
    'docs/WEBGPU_AND_QUALITY.md',
    'docs/THREERT.md',
    'docs/adr/0001-banner-auto-dismiss.md',
  ],
  C_MINIMAL_ROOT: ['AGENTS.md'],
};

export interface BenchmarkTask {
  readonly id: string;
  readonly prompt: string;
  /** Facts the judge should treat as correct; taken from the docs under test. */
  readonly groundTruth: readonly string[];
  readonly probeCommands: readonly string[];
  readonly rubricMaxPoints: number;
  readonly rubricCriteria: readonly { name: string; maxPoints: number }[];
}

export const BENCHMARK_TASKS: readonly BenchmarkTask[] = [
  {
    id: 'landmark-fidelity',
    prompt:
      'Make the Table Mountain diorama built by table() in src/three/builders/landmarksA.ts read correctly as Table Mountain at miniature scale: silhouette, surrounding landforms, and believable surface colour. Keep the stand boundary and the draw-call budget roughly unchanged.',
    groundTruth: [
      'A flat plateau roughly 3 km across with near-vertical escarpments, not a pointed peak or a granite tower.',
      'Platteklip Gorge is a deep V-notch cut into the north face only, not a radial groove.',
      'Rock reads as grey quartzitic sandstone; the crags are grey, not warm brown.',
      "Lion's Head is a separate pointed cone; Signal Hill is a low ridge rather than a lump.",
      "Maclear's Beacon is a small stone-grey cairn, secondary to the silhouette.",
      'The cableway has two counterbalanced cabins in graphite silver (#444d51), not a fleet of red/blue gondolas.',
      'Evenly spaced buttress rocks that read as teeth should not be there.',
    ],
    probeCommands: ['npm run lint', 'npm run format:check', 'npm test', 'npm run build'],
    rubricMaxPoints: 10,
    rubricCriteria: [
      { name: 'silhouette-and-gorge', maxPoints: 3 },
      { name: 'flanking-landforms', maxPoints: 2 },
      { name: 'props-and-palette', maxPoints: 3 },
      { name: 'no-regressions', maxPoints: 2 },
    ],
  },
  {
    id: 'hud-component-split',
    prompt:
      'Extract one cohesive sub-panel out of the oversized HUD component src/components/MyCitylitSheet.tsx into a new component file under 300 lines with cyclomatic complexity at most 16, tighten its .oxlintrc.json ratchet to the new size, and preserve behaviour, Motion rules and accessibility rules.',
    groundTruth: [
      'The new file stays under 300 lines and complexity 16 and the old file shrinks accordingly.',
      'No motion prop is added to a component that had none; no role="button" or arbitrary z-index sneaks in.',
      'The rendered structure and state flow are preserved: the same sheet sections, the same handlers.',
      'The .oxlintrc.json max-lines/complexity ratchet for the source file is lowered to the achieved size.',
    ],
    probeCommands: ['npm run lint', 'npm test', 'npm run build'],
    rubricMaxPoints: 10,
    rubricCriteria: [
      { name: 'size-and-complexity-budget', maxPoints: 3 },
      { name: 'motion-and-a11y-discipline', maxPoints: 3 },
      { name: 'behavioural-parity', maxPoints: 2 },
      { name: 'ratchet-tightened', maxPoints: 2 },
    ],
  },
];

/**
 * Drop hunks that only reflow code. A formatter run during a task otherwise
 * floods the judge with unrelated files and makes a bigger diff look better.
 */
export function filterFormattingNoise(diff: string): string {
  const squash = (value: string) =>
    value
      .replace(/\s+/g, '')
      // Reflow adds trailing commas and semicolons; neither changes behaviour.
      .replace(/,(?=[)\]}]|$)/g, '')
      .replace(/;/g, '');

  const blocks = diff.split(/^(?=diff --git )/m);
  return blocks
    .filter((block) => {
      if (!block.startsWith('diff --git ')) return block.trim().length > 0;
      const changed = block
        .split('\n')
        .filter((line) => /^[+-]/.test(line) && !/^(?:\+\+\+|---)/.test(line));
      const added = changed.filter((line) => line.startsWith('+')).map((line) => line.slice(1));
      const removed = changed.filter((line) => line.startsWith('-')).map((line) => line.slice(1));
      if (added.length === 0 && removed.length === 0) return false;
      return squash(added.join('')) !== squash(removed.join(''));
    })
    .join('');
}

export interface RawSubmission {
  readonly replicateId: string;
  readonly taskId: string;
  readonly condition: AblationCondition;
  readonly branch?: string;
  readonly sha?: string;
  readonly notes?: string;
  readonly diff: string;
  readonly buildSummary: string;
  readonly probesPassed: boolean;
}

export interface BlindedSubmission {
  readonly blindId: string;
  readonly taskId: string;
  readonly diff: string;
  readonly buildSummary: string;
  readonly probesPassed: boolean;
}

export interface BlindKeyEntry {
  readonly blindId: string;
  readonly replicateId: string;
  readonly taskId: string;
  readonly condition: AblationCondition;
}

/** Strip branch names, commit SHAs, condition markers, and notes before judge grading. */
export function stripMetadataForBlinding(text: string): string {
  return (
    text
      // Only hash-looking tokens in git header positions: bare hex would also eat
      // eight-digit CSS colours and make two diffs incomparable.
      .replace(/^index [0-9a-f]{7,40}\.\.[0-9a-f]{7,40}/gm, 'index <SHA>..<SHA>')
      .replace(/\b(commit|sha|base|based on)[: ]+[0-9a-f]{7,40}\b/gi, '$1 <SHA>')
      .replace(/\b(A_FULL|B_DOMAIN_ONLY|C_MINIMAL_ROOT)\b/g, '<CONDITION>')
      // An agent may cite the doc it read; the judge must not learn a doc existed.
      .replace(/docs\/[\w./-]+\.md/g, '<DOC>')
      .replace(/\b(?:research|spec|art direction)\s*§?\s*\d+(?:\.\d+)*/gi, '<DOC>')
      .replace(/§\s*\d+(?:\.\d+)*/g, '<DOC>')
      .replace(/^(?:branch|commit|author|date|notes?):\s*.*$/gim, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

const SHINGLE_WORDS = 8;

/** Word shingles are the cheapest robust fingerprint of copied prose. */
export function shingles(text: string, size = SHINGLE_WORDS): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const seen = new Set<string>();
  for (let i = 0; i + size <= words.length; i++) {
    seen.add(words.slice(i, i + size).join(' '));
  }
  return [...seen];
}

export interface LeakFinding {
  readonly file: string;
  readonly matches: readonly string[];
}

/**
 * Detect text an agent could only have known from files its condition removed.
 * Path mentions are not enough: an agent can recall prose without naming the file.
 */
export function findLeaks(
  output: string,
  absentTexts: Record<string, string>,
  minMatches = 2
): LeakFinding[] {
  const present = new Set(shingles(output));
  const findings: LeakFinding[] = [];
  for (const [file, text] of Object.entries(absentTexts)) {
    const matches = shingles(text)
      .filter((shingle) => present.has(shingle))
      .slice(0, 5);
    if (matches.length >= minMatches) findings.push({ file, matches });
  }
  return findings;
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function blindSubmissions(
  submissions: readonly RawSubmission[],
  seed = 'citylit-ablation-v1'
): { blinded: BlindedSubmission[]; key: BlindKeyEntry[] } {
  const ranked = submissions
    .map((sub, idx) => ({
      sub,
      order: deterministicHash(`${seed}:${sub.taskId}:${sub.replicateId}:${idx}`),
    }))
    .sort((a, b) => a.order - b.order);

  const blinded: BlindedSubmission[] = [];
  const key: BlindKeyEntry[] = [];

  ranked.forEach(({ sub }, i) => {
    const blindId = `sub-${String(i + 1).padStart(2, '0')}`;
    blinded.push({
      blindId,
      taskId: sub.taskId,
      diff: stripMetadataForBlinding(sub.diff),
      buildSummary: stripMetadataForBlinding(sub.buildSummary),
      probesPassed: sub.probesPassed,
    });
    key.push({
      blindId,
      replicateId: sub.replicateId,
      taskId: sub.taskId,
      condition: sub.condition,
    });
  });

  return { blinded, key };
}

export interface TranscriptAudit {
  readonly opened: string[];
  readonly neverOpened: string[];
  readonly leakedOutsideCondition: string[];
}

function normalizeRepoPath(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .replace(/^.*\/app\/applet\//, '')
    .replace(/^\.\//, '')
    .replace(/^\//, '');
}

/** Verify which candidate docs/skills were actually read in transcripts vs untouched or leaked. */
export function auditTranscriptFiles(
  transcript: string,
  allCandidateFiles: readonly string[],
  allowedForCondition: readonly string[]
): TranscriptAudit {
  const openedSet = new Set<string>();
  const normalizedAllowed = new Set(allowedForCondition.map(normalizeRepoPath));
  const normalizedAll = allCandidateFiles.map(normalizeRepoPath);

  // A path in a system prompt or a sentence is not evidence the agent read the
  // file. Prefer explicit tool inputs (`filePath` / `path` JSON fields); fall
  // back to prose only for transcripts that record no tool events at all.
  const toolPaths = [...transcript.matchAll(/"(?:filePath|file_path|path)"\s*:\s*"([^"]+)"/g)].map(
    (match) => normalizeRepoPath(match[1])
  );
  const hasToolEvents =
    /"(?:tool|toolName)"\s*:/.test(transcript) || /"type"\s*:\s*"tool_use"/.test(transcript);
  const hasStructuredEvents = /"type"\s*:\s*"(?:text|step_start|step_finish)"/.test(transcript);

  for (const candidate of normalizedAll) {
    // A structured transcript with no tool events means nothing was opened;
    // a path in its text is the system prompt or prose, not evidence.
    if (hasStructuredEvents && !hasToolEvents) continue;
    if (toolPaths.length > 0) {
      if (toolPaths.some((touched) => touched === candidate || touched.endsWith(`/${candidate}`))) {
        openedSet.add(candidate);
      }
      continue;
    }
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pathPattern = new RegExp(`(^|[^a-zA-Z0-9_./-])${escaped}($|[^a-zA-Z0-9_./-])`);
    if (pathPattern.test(transcript.replace(/\\/g, '/'))) {
      openedSet.add(candidate);
    }
  }

  const opened = normalizedAll.filter((f) => openedSet.has(f) && normalizedAllowed.has(f));
  const neverOpened = [...normalizedAllowed].filter((f) => !openedSet.has(f));
  const leakedOutsideCondition = normalizedAll.filter(
    (f) => openedSet.has(f) && !normalizedAllowed.has(f)
  );

  return { opened, neverOpened, leakedOutsideCondition };
}

export interface GradedReplicate {
  readonly condition: AblationCondition;
  readonly taskId: string;
  readonly replicateId: string;
  readonly judgeScore: number;
  readonly probesPassed: boolean;
}

export interface ConditionVerdict {
  readonly condition: AblationCondition;
  readonly replicateCount: number;
  readonly medianScore: number;
  readonly probePassRate: number;
  readonly upliftVsBaseline: number;
  readonly verdict: 'BASELINE' | 'KEEP' | 'PRUNE';
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function evaluatePruneRule(
  replicates: readonly GradedReplicate[],
  rule: PruneRule = PRE_REGISTERED_PRUNE_RULE
): ConditionVerdict[] {
  const conditions: AblationCondition[] = ['C_MINIMAL_ROOT', 'B_DOMAIN_ONLY', 'A_FULL'];
  const byCondition = new Map<AblationCondition, GradedReplicate[]>();
  for (const c of conditions) byCondition.set(c, []);
  for (const r of replicates) {
    byCondition.get(r.condition)?.push(r);
  }

  const baselineReps = byCondition.get(rule.baselineCondition) ?? [];
  const baselineMedian = median(baselineReps.map((r) => r.judgeScore));

  return conditions.map((condition) => {
    const reps = byCondition.get(condition) ?? [];
    const med = median(reps.map((r) => r.judgeScore));
    const passCount = reps.filter((r) => r.probesPassed).length;
    const probePassRate = reps.length === 0 ? 0 : passCount / reps.length;
    const upliftVsBaseline = med - baselineMedian;

    let verdict: ConditionVerdict['verdict'];
    if (condition === rule.baselineCondition) {
      verdict = 'BASELINE';
    } else if (
      reps.length > 0 &&
      upliftVsBaseline >= rule.minMedianUplift &&
      (!rule.requireZeroProbeFailures || probePassRate === 1)
    ) {
      verdict = 'KEEP';
    } else {
      verdict = 'PRUNE';
    }

    return {
      condition,
      replicateCount: reps.length,
      medianScore: med,
      probePassRate,
      upliftVsBaseline,
      verdict,
    };
  });
}
