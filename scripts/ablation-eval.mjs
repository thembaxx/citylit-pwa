#!/usr/bin/env node
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  auditTranscriptFiles,
  BENCHMARK_TASKS,
  blindSubmissions,
  CANDIDATE_TEXT_FILES,
  evaluatePruneRule,
  PRE_REGISTERED_PRUNE_RULE,
} from '../src/lib/ablationEval.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const ALL_CANDIDATES = CANDIDATE_TEXT_FILES.A_FULL;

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
    if (entry.name === '.git' || entry.name === 'dist' || entry.name === 'dev-dist') continue;
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    const rel = path.relative(ROOT, srcPath).replace(/\\/g, '/');

    if (entry.name === 'node_modules') {
      fs.symlinkSync(srcPath, dstPath, 'dir');
      continue;
    }

    if (entry.isDirectory()) {
      copyTreeFiltered(srcPath, dstPath, allowedSet);
    } else {
      if (ALL_CANDIDATES.includes(rel) && !allowedSet.has(rel)) continue;
      fs.copyFileSync(srcPath, dstPath);
    }
  }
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

function prepare(outDir, replicates) {
  fs.mkdirSync(outDir, { recursive: true });
  const runs = [];
  const conditions = /** @type {AblationCondition[]} */ (Object.keys(CANDIDATE_TEXT_FILES));
  for (const task of BENCHMARK_TASKS) {
    for (const condition of conditions) {
      const allowed = new Set(CANDIDATE_TEXT_FILES[condition]);
      for (let r = 1; r <= replicates; r++) {
        const replicateId = `${task.id}-${condition}-r${r}`;
        const workdir = path.join(outDir, 'workspaces', replicateId);
        copyTreeFiltered(ROOT, workdir, allowed);
        runs.push({ replicateId, taskId: task.id, condition, replicate: r, workdir });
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
      const out = execSync(cmd, { cwd: workdir, encoding: 'utf8', stdio: 'pipe' });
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
    });
  } catch (err) {
    // diff exits 1 when differences exist
    return typeof err.stdout === 'string' ? err.stdout : '';
  }
}

function runAll(outDir, agentCmdTemplate) {
  const manifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
  const submissions = [];
  const audits = [];

  for (const run of manifest.runs) {
    const task = BENCHMARK_TASKS.find((t) => t.id === run.taskId);
    const transcriptPath = path.join(outDir, `${run.replicateId}.transcript.log`);
    const cmd = agentCmdTemplate
      .replaceAll('{workdir}', run.workdir)
      .replaceAll('{prompt}', task.prompt.replace(/"/g, '\\"'))
      .replaceAll('{transcript}', transcriptPath);

    const stdout = execSync(cmd, { cwd: run.workdir, encoding: 'utf8' });
    if (!fs.existsSync(transcriptPath)) fs.writeFileSync(transcriptPath, stdout);

    const transcript = fs.readFileSync(transcriptPath, 'utf8');
    const leakAudit = auditTranscriptFiles(
      transcript,
      ALL_CANDIDATES,
      CANDIDATE_TEXT_FILES[run.condition]
    );
    audits.push({ ...run, ...leakAudit });

    const probes = runProbes(run.workdir, task.probeCommands);
    const diff = computeDirDiff(ROOT, run.workdir);
    submissions.push({
      replicateId: run.replicateId,
      taskId: run.taskId,
      condition: run.condition,
      diff,
      buildSummary: probes.summary,
      probesPassed: probes.passed,
    });
  }

  fs.writeFileSync(path.join(outDir, 'submissions.json'), JSON.stringify(submissions, null, 2));
  fs.writeFileSync(path.join(outDir, 'transcript-audits.json'), JSON.stringify(audits, null, 2));

  const { blinded, key } = blindSubmissions(submissions);
  fs.writeFileSync(path.join(outDir, 'blinded.json'), JSON.stringify(blinded, null, 2));
  fs.writeFileSync(path.join(outDir, 'sealed-key.json'), JSON.stringify(key, null, 2));
  console.log(`Completed ${submissions.length} runs; wrote blinded.json and sealed-key.json.`);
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
    const cmd = judgeCmdTemplate.replaceAll('{bundle}', bundlePath);
    const raw = execSync(cmd, { encoding: 'utf8' });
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
else if (args.prepare) prepare(args.out || '.tmp-ablation', Number(args.replicates || 3));
else if (args.run) runAll(args.dir || '.tmp-ablation', args['agent-cmd']);
else if (args.grade) gradeAndReport(args.dir || '.tmp-ablation', args['judge-cmd']);
else {
  console.log(
    'Usage:\n' +
      '  node scripts/ablation-eval.mjs --plan\n' +
      '  node scripts/ablation-eval.mjs --prepare --out <dir> --replicates 3\n' +
      '  node scripts/ablation-eval.mjs --run --dir <dir> --agent-cmd "<cmd>"\n' +
      '  node scripts/ablation-eval.mjs --grade --dir <dir> --judge-cmd "<cmd>"'
  );
}
