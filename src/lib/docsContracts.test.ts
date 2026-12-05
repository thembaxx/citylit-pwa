import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Contracts for agent-facing prose.
 *
 * Every rule here was previously an instruction in a markdown file. Keeping the
 * rule executable means the text can shrink to what only judgement can hold,
 * while drift (stale links, stale counts, stale line numbers, oversized
 * instructions) fails in CI instead of being re-read and misapplied by an agent.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');
const exists = (relPath: string) => fs.existsSync(path.join(ROOT, relPath));

function walk(relDir: string, filter: (file: string) => boolean): string[] {
  const found: string[] = [];
  const visit = (rel: string) => {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) return;
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const child = path.posix.join(rel, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') visit(child);
      } else if (filter(child)) {
        found.push(child);
      }
    }
  };
  visit(relDir);
  return found;
}

const AGENT_DOCS = [
  'AGENTS.md',
  'apps/native/AGENTS.md',
  ...walk('apps/native/.agents/skills', (file) => file.endsWith('SKILL.md')),
  ...walk('docs', (file) => file.endsWith('.md')),
  'scripts/README.md',
].filter(exists);

const PACKAGE = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

/**
 * Ratchets, not targets: a doc may shrink freely, but growth needs a deliberate
 * edit here, which is the moment to ask whether the sentence earns its tokens.
 */
const BUDGETS: Record<string, number> = {
  'AGENTS.md': 700,
  'apps/native/AGENTS.md': 1400,
  'scripts/README.md': 2000,
  'docs/LANDMARK-RESEARCH.md': 61_000,
  'docs/LANDMARK_ART_DIRECTION.md': 48_000,
  'docs/WEBGPU_AND_QUALITY.md': 6000,
  'docs/THREERT.md': 2500,
  'docs/qa-mobile.md': 3000,
  'docs/adr/0001-banner-auto-dismiss.md': 3000,
};

test('agent docs are discoverable and bounded in size', () => {
  assert.ok(AGENT_DOCS.includes('AGENTS.md'));
  for (const doc of AGENT_DOCS) {
    const bytes = Buffer.byteLength(read(doc));
    const budget = doc.endsWith('SKILL.md') ? 900 : BUDGETS[doc];
    assert.ok(budget, `${doc} has no size budget; add one to BUDGETS in this test`);
    assert.ok(bytes <= budget, `${doc} is ${bytes} bytes, over its ${budget}-byte budget`);
  }
});

test('markdown links in agent docs resolve', () => {
  for (const doc of AGENT_DOCS) {
    const text = read(doc);
    for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (target.includes(':') || target.startsWith('#')) continue;
      const clean = target.split('#')[0].split('?')[0];
      if (!clean) continue;
      const resolved = path.posix.normalize(
        path.posix.join(path.posix.dirname(doc), decodeURIComponent(clean))
      );
      assert.ok(exists(resolved), `${doc} links to missing ${clean}`);
    }
  }
});

test('every referenced script and package command exists', () => {
  for (const doc of AGENT_DOCS) {
    const text = read(doc);
    for (const match of text.matchAll(/(?:pnpm|npm run) ([\w:.-]+)/g)) {
      const name = match[1];
      if (['install', 'add', 'exec', 'dlx'].includes(name)) continue;
      assert.ok(
        PACKAGE.scripts[name],
        `${doc} tells the reader to run "${name}", which package.json does not define`
      );
    }
    for (const match of text.matchAll(/(?:^|[\s`(])(scripts\/[\w./-]+\.mjs)/gm)) {
      assert.ok(exists(match[1]), `${doc} references missing ${match[1]}`);
    }
  }
});

test('agent docs point at symbols, never at source line numbers', () => {
  for (const doc of AGENT_DOCS) {
    const offenders = [...read(doc).matchAll(/[\w./-]+\.(?:ts|tsx|mjs|css|json|html):\d+/g)];
    assert.equal(
      offenders.length,
      0,
      `${doc} cites line numbers (${offenders.map((m) => m[0]).join(', ')}); name the symbol instead`
    );
  }
});

test('docs do not restate the landmark count', () => {
  for (const doc of [...AGENT_DOCS, 'README.md']) {
    const text = read(doc);
    const claims = [...text.matchAll(/\b\d+\s+landmarks?\b/gi)];
    assert.equal(
      claims.length,
      0,
      `${doc} hardcodes a landmark count (${claims.map((m) => m[0]).join(', ')}); LANDMARKS.length is the source`
    );
  }
});

test('scripts derive the landmark count from the catalog', () => {
  for (const file of walk('scripts', (path_) => path_.endsWith('.mjs'))) {
    const text = read(file);
    assert.doesNotMatch(
      text,
      /EXPECTED_LANDMARKS\s*=\s*\d+/,
      `${file} hardcodes EXPECTED_LANDMARKS`
    );
    assert.doesNotMatch(
      text,
      /LANDMARKS\?\.length\s*\|\|\s*\d+/,
      `${file} hardcodes a landmark fallback`
    );
  }
});

test('root instructions do not restate lint configuration', () => {
  for (const doc of ['AGENTS.md', 'apps/native/AGENTS.md'].filter(exists)) {
    const text = read(doc);
    assert.doesNotMatch(
      text,
      /jsx-a11y\/|citylit\/|react\/|max-lines|complexity|oxlint/,
      `${doc} enumerates lint rules; .oxlintrc.json is the source and CI enforces it`
    );
  }
});

test('ADRs stay small, numbered and structurally complete', () => {
  if (!exists('docs/adr')) return; // a checkout without docs has no ADR to check
  const files = fs
    .readdirSync(path.join(ROOT, 'docs/adr'))
    .filter((file) => file.endsWith('.md'))
    .sort();
  assert.ok(files.length > 0, 'docs/adr has no ADRs');
  files.forEach((file, index) => {
    assert.match(file, /^\d{4}-[a-z0-9-]+\.md$/, `${file} is not NNNN-slug.md`);
    assert.equal(Number(file.slice(0, 4)), index + 1, `ADR numbering has a gap at ${file}`);
    const text = read(path.posix.join('docs/adr', file));
    for (const heading of ['Context', 'Decision', 'Consequences']) {
      assert.match(text, new RegExp(`^## ${heading}$`, 'm'), `${file} has no "## ${heading}"`);
    }
    assert.match(
      text,
      /^Status:\s*(proposed|accepted|superseded|rejected)/im,
      `${file} has no Status line`
    );
    assert.ok(text.split(/\s+/).length <= 500, `${file} is too long to be a decision record`);
  });
});

test('docs referenced from code exist', () => {
  if (!exists('docs')) return; // the docs tree is optional in trimmed checkouts
  for (const file of walk('src', (path_) => /\.(ts|tsx)$/.test(path_))) {
    for (const match of read(file).matchAll(/docs\/[A-Za-z0-9_./-]+\.md/g)) {
      assert.ok(exists(match[0]), `${file} references missing ${match[0]}`);
    }
  }
});

test('README rendering claims match the code', () => {
  const engine = read('src/three/CitylitEngine.ts');
  const renderer = read('src/three/renderer/SceneRenderer.ts');
  const vite = read('vite.config.ts');
  const osm = read('src/services/osmService.ts');

  assert.match(engine + renderer, /PCFShadowMap/);
  assert.doesNotMatch(engine + renderer, /VSMShadowMap/);
  assert.match(engine, /new THREE\.FogExp2/);
  assert.match(engine, /ACESFilmicToneMapping/);
  assert.match(vite, /registerType:\s*'autoUpdate'/);
  assert.equal(
    exists('public/sw.js'),
    false,
    'the service worker is generated; no hand-written sw.js'
  );
  assert.match(osm, /CACHE_TTL\s*=\s*7 \* 24 \* 60 \* 60 \* 1000/);
});

test('the ThreeRT page and the host type agree on the contract name', () => {
  if (!exists('docs/THREERT.md')) return;
  const host = read('src/three/cinematic/nativeHost.ts');
  const doc = read('docs/THREERT.md');
  assert.match(host, /__CITYLIT_NATIVE_HOST__/);
  assert.match(doc, /__CITYLIT_NATIVE_HOST__/);
  assert.match(host, /threert:\/\/open/);
  assert.doesNotMatch(
    doc,
    /window\.__CITYLIT_NATIVE_HOST__\s*=\s*\{/,
    'doc re-declares the interface'
  );
});
