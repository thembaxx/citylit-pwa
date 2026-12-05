#!/usr/bin/env node
/**
 * Blind judge for one ablation bundle. Uses a model distinct from the agent's,
 * sees only the stripped diff, build summary, probe status and rubric, and emits
 * the score object the harness aggregates.
 *
 *   node scripts/ablation-judge.mjs --bundle <bundle.json>
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const bundlePath = process.argv[process.argv.indexOf('--bundle') + 1];
if (!bundlePath) {
  console.error('Usage: node scripts/ablation-judge.mjs --bundle <bundle.json>');
  process.exit(2);
}
const bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));
const model = process.env.ABLATION_JUDGE_MODEL || 'openrouter/google/gemma-4-31b-it:free';

const prompt = [
  'You are grading one isolated software change. You do not know which instructions the agent had.',
  'Score only the diff, its build/probe result and the rubric. Be strict and numeric.',
  `Task: ${bundle.taskId}`,
  `Rubric: ${JSON.stringify(bundle.rubric)}`,
  `Probes passed: ${bundle.probesPassed}`,
  `Build summary:\n${bundle.buildSummary}`,
  `Diff:\n${bundle.diff}`,
  'Return ONLY a JSON object: {"score": <0-10>, "criteria": {"<name>": <points>}, "reason": "<one sentence>"}',
].join('\n\n');

const quote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
const command = [
  'opencode run',
  '--archived --auto --format json',
  `-m ${quote(model)}`,
  quote(prompt),
  '< /dev/null',
].join(' ');

const run = spawnSync('bash', ['-lc', command], {
  encoding: 'utf8',
  timeout: Number(process.env.ABLATION_TIMEOUT_MS || 900_000),
  stdio: ['ignore', 'pipe', 'pipe'],
  maxBuffer: 64 * 1024 * 1024,
});

const texts = [];
for (const line of (run.stdout ?? '').split(/\r?\n/)) {
  try {
    const event = JSON.parse(line);
    if (event.type === 'text' && event.part?.text) texts.push(event.part.text);
  } catch {
    // Non-JSON noise from the CLI is not judge output.
  }
}

const answer = texts.join('\n');
const match = answer.match(/\{[\s\S]*\}/);
if (!match) {
  console.error(`judge produced no JSON object\n${answer.slice(-800)}\n${run.stderr ?? ''}`);
  process.exit(1);
}
const parsed = JSON.parse(match[0]);
if (typeof parsed.score !== 'number') {
  console.error(`judge score is not numeric: ${match[0]}`);
  process.exit(1);
}
console.log(JSON.stringify(parsed));
