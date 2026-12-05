#!/usr/bin/env node
/**
 * One isolated ablation agent run.
 *
 * OpenCode hangs when stdin is a closed pipe on Windows, so stdin is /dev/null
 * and the model prompt is passed as an argument. stdout is the NDJSON event log,
 * which is the transcript the leak audit parses for real file-read tool calls.
 *
 *   node scripts/ablation-agent.mjs --workdir <dir> --prompt <text> --transcript <file>
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const workdir = path.resolve(arg('workdir') ?? process.cwd());
const prompt = arg('prompt');
const transcript = arg('transcript');
if (!prompt || !transcript) {
  console.error('Usage: node scripts/ablation-agent.mjs --workdir <dir> --prompt <text> --transcript <file>');
  process.exit(2);
}

const model = process.env.ABLATION_AGENT_MODEL || 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free';
const quote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;
const command = [
  'opencode run',
  '--archived --auto --format json',
  `-m ${quote(model)}`,
  quote(prompt),
  '< /dev/null',
].join(' ');

const run = spawnSync('bash', ['-lc', command], {
  cwd: workdir,
  stdio: ['ignore', 'pipe', 'pipe'],
  encoding: 'utf8',
  timeout: Number(process.env.ABLATION_TIMEOUT_MS || 1_800_000),
  maxBuffer: 64 * 1024 * 1024,
});

fs.writeFileSync(transcript, run.stdout ?? '');
if (run.stderr) fs.appendFileSync(transcript, `\n--- stderr ---\n${run.stderr}`);
if (run.error) fs.appendFileSync(transcript, `\n--- error ---\n${String(run.error)}`);
process.exit(run.status ?? 1);
