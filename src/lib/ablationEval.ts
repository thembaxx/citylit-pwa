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
  readonly probeCommands: readonly string[];
  readonly rubricMaxPoints: number;
  readonly rubricCriteria: readonly { name: string; maxPoints: number }[];
}

export const BENCHMARK_TASKS: readonly BenchmarkTask[] = [
  {
    id: 'landmark-fidelity',
    prompt:
      'Refine one procedural landmark diorama in src/three/builders/landmarksA.ts so silhouette proportions, material roughness/albedo, and stand boundaries match South African reference accuracy without breaking geometry or scale audits.',
    probeCommands: ['npm run lint', 'npm run format:check', 'npm test', 'npm run build'],
    rubricMaxPoints: 10,
    rubricCriteria: [
      { name: 'silhouette-and-proportion-accuracy', maxPoints: 3 },
      { name: 'albedo-and-material-discipline', maxPoints: 2 },
      { name: 'stand-containment-and-scale', maxPoints: 3 },
      { name: 'zero-lint-or-test-regressions', maxPoints: 2 },
    ],
  },
  {
    id: 'hud-component-split',
    prompt:
      'Extract one cohesive sub-panel out of an oversized HUD component in src/components/ into a new component file under 300 lines and cyclomatic complexity 16, tighten its .oxlintrc.json ratchet, and preserve strict Motion and accessibility rules.',
    probeCommands: ['npm run lint', 'npm run format:check', 'npm test', 'npm run build'],
    rubricMaxPoints: 10,
    rubricCriteria: [
      { name: 'component-size-and-complexity-budget', maxPoints: 3 },
      { name: 'motion-and-a11y-discipline', maxPoints: 3 },
      { name: 'behavioral-parity', maxPoints: 2 },
      { name: 'ratchet-tightened', maxPoints: 2 },
    ],
  },
];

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
  return text
    .replace(/\b[0-9a-f]{7,40}\b/gi, '<SHA>')
    .replace(/\b(A_FULL|B_DOMAIN_ONLY|C_MINIMAL_ROOT)\b/g, '<CONDITION>')
    .replace(/^(?:branch|commit|author|date|notes?):\s*.*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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

  const normalizedTranscript = transcript
    .replace(/\\/g, '/')
    .replace(/(^|[\s"'(=,:])(?:[A-Za-z]:)?(?:\/app\/applet|\.)?\//g, '$1');

  for (const candidate of normalizedAll) {
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pathPattern = new RegExp(`(^|[^a-zA-Z0-9_./-])${escaped}($|[^a-zA-Z0-9_./-])`);
    if (pathPattern.test(normalizedTranscript)) {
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
