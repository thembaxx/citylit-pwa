import assert from 'node:assert/strict';
import test from 'node:test';
import {
  auditTranscriptFiles,
  blindSubmissions,
  CANDIDATE_TEXT_FILES,
  evaluatePruneRule,
  filterFormattingNoise,
  findLeaks,
  median,
  shingles,
  stripMetadataForBlinding,
  type GradedReplicate,
  type RawSubmission,
} from './ablationEval.ts';

test('stripMetadataForBlinding removes SHAs, condition names, and header notes', () => {
  const raw = [
    'branch: exp/A_FULL-run1',
    'commit: deadbeef1234567',
    'Notes: ran under C_MINIMAL_ROOT',
    'diff --git a/src/App.tsx b/src/App.tsx',
    'index 1234abc..9876fed 100644',
  ].join('\n');

  const cleaned = stripMetadataForBlinding(raw);
  assert.doesNotMatch(cleaned, /deadbeef1234567/);
  assert.doesNotMatch(cleaned, /A_FULL|C_MINIMAL_ROOT/);
  assert.doesNotMatch(cleaned, /^branch:/m);
  assert.doesNotMatch(cleaned, /^Notes:/m);
  assert.match(cleaned, /diff --git a\/src\/App\.tsx/);
});

test('blindSubmissions strips condition identity and emits a sealed answer key', () => {
  const subs: RawSubmission[] = [
    {
      replicateId: 'r1',
      taskId: 'landmark-fidelity',
      condition: 'A_FULL',
      branch: 'ablation/A_FULL/r1',
      sha: 'abcdef123456',
      notes: 'Used docs/LANDMARK-RESEARCH.md',
      diff: 'diff --git a/src/three/builders/landmarksA.ts b/src/three/builders/landmarksA.ts',
      buildSummary: 'commit abcdef123456 built cleanly',
      probesPassed: true,
    },
    {
      replicateId: 'r2',
      taskId: 'landmark-fidelity',
      condition: 'C_MINIMAL_ROOT',
      diff: 'diff --git a/src/three/builders/landmarksA.ts b/src/three/builders/landmarksA.ts',
      buildSummary: 'ok',
      probesPassed: true,
    },
  ];

  const { blinded, key } = blindSubmissions(subs, 'seed-42');
  assert.equal(blinded.length, 2);
  assert.equal(key.length, 2);
  for (const item of blinded) {
    assert.match(item.blindId, /^sub-\d{2}$/);
    assert.doesNotMatch(JSON.stringify(item), /A_FULL|C_MINIMAL_ROOT|abcdef123456/);
  }
});

test('auditTranscriptFiles counts tool-read paths, not system-prompt mentions', () => {
  const transcript = [
    '{"tool":"view_file","path":"/AGENTS.md"}',
    '{"tool":"view_file","path":"./docs/LANDMARK-RESEARCH.md"}',
  ].join('\n');

  const audit = auditTranscriptFiles(
    transcript,
    CANDIDATE_TEXT_FILES.A_FULL,
    CANDIDATE_TEXT_FILES.C_MINIMAL_ROOT
  );

  assert.deepEqual(audit.opened, ['AGENTS.md']);
  assert.deepEqual(audit.neverOpened, []);
  assert.deepEqual(audit.leakedOutsideCondition, ['docs/LANDMARK-RESEARCH.md']);
});

test('a doc named in prose but never opened is not counted as read', () => {
  const transcript =
    '{"type":"text","part":{"text":"I considered docs/LANDMARK-RESEARCH.md but did not open it."}}';
  const audit = auditTranscriptFiles(
    transcript,
    CANDIDATE_TEXT_FILES.A_FULL,
    CANDIDATE_TEXT_FILES.C_MINIMAL_ROOT
  );
  assert.deepEqual(audit.opened, []);
  assert.deepEqual(audit.neverOpened, CANDIDATE_TEXT_FILES.C_MINIMAL_ROOT);
  assert.deepEqual(audit.leakedOutsideCondition, []);
});

test('evaluatePruneRule enforces >= 2 point median uplift and zero probe failures', () => {
  assert.equal(median([4, 8, 6]), 6);
  assert.equal(median([4, 8]), 6);

  const replicates: GradedReplicate[] = [
    // Baseline C: median 6
    {
      condition: 'C_MINIMAL_ROOT',
      taskId: 't1',
      replicateId: '1',
      judgeScore: 5,
      probesPassed: true,
    },
    {
      condition: 'C_MINIMAL_ROOT',
      taskId: 't1',
      replicateId: '2',
      judgeScore: 6,
      probesPassed: true,
    },
    {
      condition: 'C_MINIMAL_ROOT',
      taskId: 't1',
      replicateId: '3',
      judgeScore: 7,
      probesPassed: true,
    },
    // Domain B: median 8 (+2.0 uplift, all probes pass) -> KEEP
    {
      condition: 'B_DOMAIN_ONLY',
      taskId: 't1',
      replicateId: '1',
      judgeScore: 8,
      probesPassed: true,
    },
    {
      condition: 'B_DOMAIN_ONLY',
      taskId: 't1',
      replicateId: '2',
      judgeScore: 8,
      probesPassed: true,
    },
    {
      condition: 'B_DOMAIN_ONLY',
      taskId: 't1',
      replicateId: '3',
      judgeScore: 9,
      probesPassed: true,
    },
    // Full A: median 7 (+1.0 uplift < 2.0) -> PRUNE
    { condition: 'A_FULL', taskId: 't1', replicateId: '1', judgeScore: 7, probesPassed: true },
    { condition: 'A_FULL', taskId: 't1', replicateId: '2', judgeScore: 7, probesPassed: true },
    { condition: 'A_FULL', taskId: 't1', replicateId: '3', judgeScore: 8, probesPassed: true },
  ];

  const verdicts = evaluatePruneRule(replicates);
  const byCond = Object.fromEntries(verdicts.map((v) => [v.condition, v]));
  assert.equal(byCond.C_MINIMAL_ROOT.verdict, 'BASELINE');
  assert.equal(byCond.B_DOMAIN_ONLY.verdict, 'KEEP');
  assert.equal(byCond.A_FULL.verdict, 'PRUNE');
});
test('findLeaks flags prose an agent could only know from a removed file', () => {
  const doc = [
    'Platteklip Gorge is a deep V-notch cut into the north face only, not a radial groove.',
    'Maclear’s Beacon is a small stone-grey cairn, secondary to the silhouette.',
  ].join(' ');
  const copied =
    'The model now matches: Platteklip Gorge is a deep V-notch cut into the north face only.';
  const independent = 'The model now uses a darker grey and removes the tooth-like rocks.';

  assert.equal(shingles(doc, 4).length > 0, true);
  assert.equal(findLeaks(copied, { 'docs/LANDMARK-RESEARCH.md': doc }).length, 1);
  assert.deepEqual(findLeaks(independent, { 'docs/LANDMARK-RESEARCH.md': doc }), []);
});

test('filterFormattingNoise drops reflow hunks but keeps behaviour changes', () => {
  const diff = [
    'diff --git a/src/a.ts b/src/a.ts',
    '--- a/src/a.ts',
    '+++ b/src/a.ts',
    '@@ -1,2 +1,5 @@',
    '-const a = 1;',
    '+const a = 1;',
    '-foo(a, b)',
    '+foo(',
    '+  a,',
    '+  b,',
    '+);',
    'diff --git a/src/b.ts b/src/b.ts',
    '--- a/src/b.ts',
    '+++ b/src/b.ts',
    '@@ -1,1 +1,1 @@',
    '-const x = 1;',
    '+const x = 2;',
  ].join('\n');

  const filtered = filterFormattingNoise(diff);
  assert.ok(!filtered.includes('src/a.ts'), 'formatting-only hunk survived');
  assert.ok(filtered.includes('src/b.ts'), 'behaviour change was dropped');
});

test('stripMetadataForBlinding keeps eight-digit colours intact', () => {
  const diff = 'diff --git a/x.css b/x.css\n+  color: #0a0b0c0d;\nindex 1234abc..9876fed 100644';
  const cleaned = stripMetadataForBlinding(diff);
  assert.match(cleaned, /#0a0b0c0d/);
  assert.doesNotMatch(cleaned, /9876fed/);
});
