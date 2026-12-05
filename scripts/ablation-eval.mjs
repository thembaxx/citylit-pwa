#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  auditTranscriptFiles,
  BENCHMARK_TASKS,
  blindSubmissions,
  CANDIDATE_TEXT_FILES,
  evaluatePruneRule,
  filterFormattingNoise,
  PRE_REGISTERED_PRUNE_RULE,
} from '../src/lib/ablationEval.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const ALL_CANDIDATES = CANDIDATE_TEXT_FILES.A_FULL;
// On Windows execSync uses cmd.exe, which does not understand the single-quoted
// paths and prompts the wrappers emit. Git Bash is the host shell here.
const SHELL = process.platform === 'win32' ? 'bash' : undefined;
const DEFAULT_OUT = path.join(os.tmpdir(), 'citylit-ablation');

/** Large binary/artifact trees are not text under test; copying them 9x buys nothing. */
const HEAVY_PREFIXES = [
  'docs/visual-baseline',
  'docs/baseline',
  'docs/phase1',
  'docs/phase2',
  'docs/creatures',
  'docs/qa',
  'qa-renderers',
  'graphify-out',
  '.shots',
  '.past',
  '.tmp_qa',
  '.cloud-attachments',
  'dist',
  'dev-dist',
];
const BINARY_FILE = /\.(?:png|jpe?g|webp|gif|glb|mp4)$/i;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) args[key] = true;
      else {
        args[key] = next;
        i++;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

function copyTreeFiltered(srcDir, dstDir, allowedSet) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    const rel = path.relative(ROOT, srcPath).replace(/\\/g, '/');

    if (HEAVY_PREFIXES.some((prefix) => rel === prefix || rel.startsWith(`${prefix}/`))) continue;

    if (entry.name === 'node_modules') {
      // A junction links the installed tree without copying it; 'dir' symlinks
      // need Developer Mode on Windows.
      fs.symlinkSync(srcPath, dstPath, process.platform === 'win32' ? 'junction' : 'dir');
      continue;
    }

    if (entry.isDirectory()) {
      copyTreeFiltered(srcPath, dstPath, allowedSet);
    } else {
      if (BINARY_FILE.test(entry.name)) continue;
      if (ALL_CANDIDATES.includes(rel) && !allowedSet.has(rel)) continue;
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

/** Each condition becomes a clean commit whose only text difference is the files under test. */
function commitWorkspace(workdir) {
  execSync('git init -q', { cwd: workdir });
  execSync('git add -A', { cwd: workdir });
  execSync(
    'git -c user.email=ablation@local -c user.name=ablation commit -qm "ablation condition"',
    { cwd: workdir }
  );
  return execSync('git rev-parse HEAD', { cwd: workdir, encoding: 'utf8' }).trim();
}

function printPlan() {
  console.log('# Pre-registered Ablation Protocol');
  console.log('Prune rule:', JSON.stringify(PRE_REGISTERED_PRUNE_RULE));
  console.log('\nConditions:');
  for (const [cond, files] of Object.entries(CANDIDATE_TEXT_FILES)) {
    console.log(`- ${cond} (${files.length} files): ${files.join(', ')}`);
  }
  console.log('\nTasks:');
  for (const task of BENCHMARK_TASKS) {
    console.log(`- ${task.id} (${task.rubricMaxPoints} pts): ${task.prompt}`);
    console.log(`  Probes: ${task.probeCommands.join(' && ')}`);
  }
}

function prepare(outDir, replicates, taskId) {
  fs.mkdirSync(outDir, { recursive: true });
  const runs = [];
  const conditions = /** @type {AblationCondition[]} */ (Object.keys(CANDIDATE_TEXT_FILES));
  const tasks = taskId ? BENCHMARK_TASKS.filter((task) => task.id === taskId) : BENCHMARK_TASKS;
  if (tasks.length === 0) throw new Error(`no benchmark task "${taskId}"`);
  for (const task of tasks) {
    for (const condition of conditions) {
      const allowed = new Set(CANDIDATE_TEXT_FILES[condition]);
      for (let r = 1; r <= replicates; r++) {
        const replicateId = `${task.id}-${condition}-r${r}`;
        const workdir = path.join(outDir, 'workspaces', replicateId);
        copyTreeFiltered(ROOT, workdir, allowed);
        const baseCommit = commitWorkspace(workdir);
        runs.push({ replicateId, taskId: task.id, condition, replicate: r, workdir, baseCommit });
      }
    }
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify({ runs }, null, 2));
  console.log(`Prepared ${runs.length} isolated workspaces in ${outDir}`);
}

function runProbes(workdir, commands) {
  const logs = [];
  let passed = true;
  for (const cmd of commands) {
    try {
      const out = execSync(cmd, { cwd: workdir, encoding: 'utf8', stdio: 'pipe', shell: SHELL });
      logs.push(`PASS: ${cmd}\n${out.slice(-400)}`);
    } catch (err) {
      passed = false;
      logs.push(`FAIL: ${cmd}\n${String(err.stdout || '')}\n${String(err.stderr || '')}`.slice(-800));
    }
  }
  return { passed, summary: logs.join('\n---\n') };
}

function computeDirDiff(baseDir, workDir) {
  try {
    return execSync(`diff -ruN --exclude=node_modules --exclude=dist "${baseDir}" "${workDir}"`, {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      shell: SHELL,
    });
  } catch (err) {
    // diff exits 1 when differences exist
    return typeof err.stdout === 'string' ? err.stdout : '';
  }
}

function runAll(outDir, agentCmdTemplate, onlyCondition) {
  const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
  const submissions = [];
  const audits = [];
  const shellQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
  const runs = onlyCondition
    ? manifest.runs.filter((run) => run.condition === onlyCondition)
    : manifest.runs;

  for (const run of runs) {
    const task = BENCHMARK_TASKS.find((t) => t.id === run.taskId);
    const transcriptPath = path.join(outDir, `${run.replicateId}.transcript.log`);
    const cmd = agentCmdTemplate
      .replaceAll('{workdir}', shellQuote(run.workdir))
      .replaceAll('{prompt}', shellQuote(task.prompt))
      .replaceAll('{transcript}', shellQuote(transcriptPath));

    // A provider error in one replicate must not discard the whole matrix.
    let agentStatus = 0;
    let agentError = '';
    try {
      const stdout = execSync(cmd, { cwd: run.workdir, encoding: 'utf8', shell: SHELL });
      if (!fs.existsSync(transcriptPath)) fs.writeFileSync(transcriptPath, stdout);
    } catch (err) {
      agentStatus = typeof err.status === 'number' ? err.status : 1;
      agentError = String(err.stderr || err.message || '').slice(-600);
      if (!fs.existsSync(transcriptPath)) fs.writeFileSync(transcriptPath, agentError);
      console.log(`  ${run.replicateId}: agent exited ${agentStatus}`);
    }

    const transcript = fs.readFileSync(transcriptPath, 'utf8');
    const leakAudit = auditTranscriptFiles(
      transcript,
      ALL_CANDIDATES,
      CANDIDATE_TEXT_FILES[run.condition]
    );
    audits.push({ ...run, ...leakAudit });

    const probes = runProbes(run.workdir, task.probeCommands);
    const diff = filterFormattingNoise(computeDirDiff(ROOT, run.workdir));
    submissions.push({
      replicateId: run.replicateId,
      taskId: run.taskId,
      condition: run.condition,
      diff,
      buildSummary: `${probes.summary}\nagent exit: ${agentStatus}${agentError ? `\n${agentError}` : ''}`,
      probesPassed: probes.passed,
    });
  }

  const suffix = onlyCondition ? `-${onlyCondition}` : '';
  fs.writeFileSync(
    path.join(outDir, `submissions${suffix}.json`),
    JSON.stringify(submissions, null, 2)
  );
  fs.writeFileSync(
    path.join(outDir, `transcript-audits${suffix}.json`),
    JSON.stringify(audits, null, 2)
  );

  if (onlyCondition) {
    console.log(`Completed ${submissions.length} ${onlyCondition} runs; merge before grading.`);
    return;
  }
  const { blinded, key } = blindSubmissions(submissions);
  fs.writeFileSync(path.join(outDir, 'blinded.json'), JSON.stringify(blinded, null, 2));
  fs.writeFileSync(path.join(outDir, 'sealed-key.json'), JSON.stringify(key, null, 2));
  console.log(`Completed ${submissions.length} runs; wrote blinded.json and sealed-key.json.`);
}

/** Combine per-condition runs into one blinded set so identity cannot leak through order. */
function mergeRuns(outDir) {
  const files = fs
    .readdirSync(outDir)
    .filter((file) => /^submissions-[A-Z_]+\.json$/.test(file))
    .sort();
  if (files.length === 0) throw new Error(`no per-condition submissions in ${outDir}`);
  const submissions = files.flatMap((file) =>
    JSON.parse(fs.readFileSync(path.join(outDir, file), 'utf8'))
  );
  const { blinded, key } = blindSubmissions(submissions);
  fs.writeFileSync(path.join(outDir, 'blinded.json'), JSON.stringify(blinded, null, 2));
  fs.writeFileSync(path.join(outDir, 'sealed-key.json'), JSON.stringify(key, null, 2));
  console.log(`Merged ${submissions.length} runs from ${files.join(', ')} into blinded.json.`);
}

function gradeAndReport(outDir, judgeCmdTemplate) {
  const blinded = JSON.parse(fs.readFileSync(path.join(outDir, 'blinded.json'), 'utf8'));
  const key = JSON.parse(fs.readFileSync(path.join(outDir, 'sealed-key.json'), 'utf8'));
  const keyMap = new Map(key.map((k) => [k.blindId, k]));
  const graded = [];

  for (const item of blinded) {
    const bundlePath = path.join(outDir, `${item.blindId}.bundle.json`);
    const task = BENCHMARK_TASKS.find((t) => t.id === item.taskId);
    fs.writeFileSync(
      bundlePath,
      JSON.stringify({ ...item, rubric: task.rubricCriteria }, null, 2)
    );
    const cmd = judgeCmdTemplate.replaceAll('{bundle}', `'${bundlePath.replace(/'/g, `'\\''`)}'`);
    const raw = execSync(cmd, { encoding: 'utf8', shell: SHELL });
    const parsed = JSON.parse(raw);
    const meta = keyMap.get(item.blindId);
    graded.push({
      condition: meta.condition,
      taskId: meta.taskId,
      replicateId: meta.replicateId,
      judgeScore: Number(parsed.score),
      probesPassed: item.probesPassed,
    });
  }

  const verdicts = evaluatePruneRule(graded);
  fs.writeFileSync(path.join(outDir, 'prune-verdict.json'), JSON.stringify(verdicts, null, 2));
  console.log(JSON.stringify(verdicts, null, 2));
}

const args = parseArgs(process.argv.slice(2));
if (args.plan) printPlan();
else if (args.prepare)
  prepare(args.out || DEFAULT_OUT, Number(args.replicates || 3), args.task);
else if (args.run)
  runAll(args.dir || DEFAULT_OUT, args['agent-cmd'], args.condition);
else if (args.merge) mergeRuns(args.dir || DEFAULT_OUT);
else if (args.grade) gradeAndReport(args.dir || DEFAULT_OUT, args['judge-cmd']);
else {
  console.log(
    'Usage:\n' +
      '  node scripts/ablation-eval.mjs --plan\n' +
      '  node scripts/ablation-eval.mjs --prepare --out <dir> --replicates 3\n' +
      '  node scripts/ablation-eval.mjs --run --dir <dir> --agent-cmd "<cmd>"\n' +
      '  node scripts/ablation-eval.mjs --grade --dir <dir> --judge-cmd "<cmd>"'
  );
}
