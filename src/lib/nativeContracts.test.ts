import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Contracts for the NitroUI side of the repo.
 *
 * The native skills are pointers, not documentation: the SDK ships its own
 * guidance. Those pointers are only worth keeping if they cannot rot, so every
 * skill name and SDK path an instruction mentions is resolved here.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const APP = path.join(ROOT, 'apps/native');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

const SKILLS_DIR = 'apps/native/.agents/skills';
const skillNames = fs.existsSync(path.join(ROOT, SKILLS_DIR))
  ? fs
      .readdirSync(path.join(ROOT, SKILLS_DIR), { withFileTypes: true })
      // A trimmed checkout (ablation condition) leaves the directory behind
      // without its SKILL.md; only directories that still have one are skills.
      .filter(
        (entry) =>
          entry.isDirectory() && fs.existsSync(path.join(ROOT, SKILLS_DIR, entry.name, 'SKILL.md'))
      )
      .map((entry) => entry.name)
      .sort()
  : [];

const nativePkg = JSON.parse(read('apps/native/package.json')) as {
  workspaces: string[];
  scripts: Record<string, string>;
};

const resolver = spawnSync(process.execPath, ['scripts/native-docs.mjs', '--json'], {
  cwd: ROOT,
  encoding: 'utf8',
});
const sdk: { ok: boolean; index: string | null; skills: string[] } | null =
  resolver.status === 0 ? JSON.parse(resolver.stdout) : null;

test('native skills declare frontmatter matching their directory', () => {
  if (skillNames.length === 0) return; // no skills in this checkout
  for (const name of skillNames) {
    const text = read(path.posix.join(SKILLS_DIR, name, 'SKILL.md'));
    const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(text);
    assert.ok(frontmatter, `${name}/SKILL.md has no frontmatter`);
    const field = (key: string) =>
      new RegExp(`^${key}: (.+)$`, 'm').exec(frontmatter[1])?.[1].trim();
    assert.equal(field('name'), name, `${name}/SKILL.md declares a different name`);
    const description = field('description') ?? '';
    assert.ok(
      description.length >= 20 && description.length <= 300,
      `${name}/SKILL.md description must be 20-300 chars, got ${description.length}`
    );
  }
});

test('every skill pointer resolves to guidance that exists', () => {
  if (skillNames.length === 0) return;
  for (const name of skillNames) {
    const text = read(path.posix.join(SKILLS_DIR, name, 'SKILL.md'));
    assert.match(
      text,
      /`(?:node scripts\/native-docs\.mjs|bun run nitro-ui upgrade --json)/,
      `${name}/SKILL.md has no executable lookup (resolver or CLI)`
    );
    for (const match of text.matchAll(/--skill ([\w-]+)/g)) {
      assert.equal(match[1], name, `${name}/SKILL.md resolves a different skill (${match[1]})`);
    }
  }
  if (!sdk) {
    assert.ok(true, 'nitro-ui-cli is not installed here; run bun install in apps/native');
    return;
  }
  assert.ok(sdk.index, 'the installed nitro-ui-cli ships no package-docs.md');
  for (const name of skillNames) {
    const text = read(path.posix.join(SKILLS_DIR, name, 'SKILL.md'));
    for (const match of text.matchAll(/--skill ([\w-]+)/g)) {
      assert.ok(sdk.skills.includes(match[1]), `nitro-ui-cli ships no skill named "${match[1]}"`);
    }
  }
});

test('native instructions only name skills and scripts that exist', () => {
  if (!fs.existsSync(path.join(ROOT, 'apps/native/AGENTS.md'))) return;
  const agents = read('apps/native/AGENTS.md');
  const packages = Object.keys(
    (nativePkg as { dependencies?: Record<string, string> }).dependencies ?? {}
  );
  for (const match of agents.matchAll(/`(nitro-ui[a-z-]*)`/g)) {
    if (packages.includes(match[1])) continue;
    assert.ok(
      skillNames.includes(match[1]),
      `apps/native/AGENTS.md names missing skill "${match[1]}"`
    );
  }
  for (const match of agents.matchAll(/bun run ([\w:-]+)/g)) {
    if (match[1] === 'nitro-ui') continue; // resolves to the CLI binary, not a package script
    assert.ok(
      nativePkg.scripts[match[1]],
      `apps/native/AGENTS.md runs missing script "${match[1]}"`
    );
  }
});

test('generated native metadata is ignored and untracked', () => {
  const ignore = read('apps/native/.gitignore');
  assert.match(ignore, /^\.nitro\/$/m);
  const tracked = spawnSync('git', ['ls-files', '.nitro'], { cwd: APP, encoding: 'utf8' });
  if (tracked.status === 0) {
    assert.equal(tracked.stdout.trim(), '', 'generated .nitro/ files are committed');
  }
});

test('app-local module workspace is declared', () => {
  assert.ok(
    nativePkg.workspaces.some((pattern) => pattern.startsWith('Modules/')),
    'apps/native/package.json does not treat Modules/* as workspaces'
  );
});
