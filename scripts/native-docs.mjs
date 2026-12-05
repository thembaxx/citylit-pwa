#!/usr/bin/env node
/**
 * Locate the docs and skills that ship inside the installed nitro-ui-cli package.
 *
 * The SDK owns the guidance; this repo does not copy it. Every native skill and
 * app instruction points here so the lookup exists once instead of in prose.
 *
 *   node scripts/native-docs.mjs                 # list what the installed SDK ships
 *   node scripts/native-docs.mjs --index         # print package-docs.md path
 *   node scripts/native-docs.mjs --skill <name>  # print skills/<name>/SKILL.md path
 *   node scripts/native-docs.mjs --json          # same, machine readable
 *
 * Exit codes: 0 found, 1 unknown skill, 2 CLI not installed.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';

const appRoot = resolve(import.meta.dirname, '..', 'apps', 'native');
const argv = process.argv.slice(2);
const wantJson = argv.includes('--json');
const flag = (name) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
};

function fail(code, message) {
  if (wantJson) console.log(JSON.stringify({ ok: false, error: message }));
  else console.error(message);
  process.exit(code);
}

if (!existsSync(join(appRoot, 'package.json'))) fail(2, 'apps/native/package.json not found');

const require = createRequire(join(appRoot, 'package.json'));
let manifest;
try {
  manifest = require.resolve('nitro-ui-cli/package.json');
} catch {
  fail(2, 'nitro-ui-cli is not installed. Run `bun install` in apps/native first.');
}

const cliDir = dirname(manifest);
const indexPath = join(cliDir, 'package-docs.md');
const skillPath = (name) => join(cliDir, 'skills', name, 'SKILL.md');

const result = {
  ok: true,
  cli: relative(appRoot, cliDir).replace(/\\/g, '/'),
  index: existsSync(indexPath) ? relative(appRoot, indexPath).replace(/\\/g, '/') : null,
  skills: [],
};

const requested = flag('--skill');
if (requested) {
  const target = skillPath(requested);
  if (!existsSync(target)) {
    fail(
      1,
      `nitro-ui-cli ships no skill named "${requested}". Run this script with no arguments to list them.`
    );
  }
  result.skills = [requested];
  result.path = relative(appRoot, target).replace(/\\/g, '/');
} else {
  const skillsDir = join(cliDir, 'skills');
  result.skills = existsSync(skillsDir)
    ? require('node:fs')
        .readdirSync(skillsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(skillPath(entry.name)))
        .map((entry) => entry.name)
        .sort()
    : [];
  result.path = result.index;
}

if (wantJson) {
  console.log(JSON.stringify(result, null, 2));
} else if (argv.includes('--index')) {
  if (!result.index) fail(1, 'package-docs.md is missing from the installed nitro-ui-cli.');
  console.log(result.index);
} else if (requested) {
  console.log(result.path);
} else {
  console.log(`SDK: ${result.cli}`);
  console.log(`Docs index: ${result.index ?? '(missing)'}`);
  console.log('Skills:');
  for (const name of result.skills) console.log(`  ${name}`);
}
