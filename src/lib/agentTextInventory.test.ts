import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { AGENT_TEXT_SURFACE, claimCounts } from './agentTextInventory.ts';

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

/** Everything an agent can be handed before it runs a command. */
function discoverAgentText(): string[] {
  return [
    'AGENTS.md',
    'README.md',
    'apps/native/AGENTS.md',
    'apps/native/README.md',
    'scripts/README.md',
    'tools/forma/README.md',
    'tools/gis/README.md',
    ...walk('docs', (file) => file.endsWith('.md')),
    ...walk('apps/native/.agents/skills', (file) => file.endsWith('SKILL.md')),
    ...walk('.opencode/plugins', (file) => file.endsWith('.js')),
  ].filter(exists);
}

// Ablation conditions intentionally remove parts of the surface; the contracts
// run in full only when the whole surface is present.
const COMPLETE = AGENT_TEXT_SURFACE.every((file) => exists(file.path));
const TRIMMED = { skip: COMPLETE ? false : 'trimmed checkout (ablation condition)' };

test('every agent-facing file is classified exactly once', TRIMMED, () => {
  const listed = new Set(AGENT_TEXT_SURFACE.map((file) => file.path));
  assert.equal(listed.size, AGENT_TEXT_SURFACE.length, 'duplicate entry in the ledger');
  for (const file of discoverAgentText()) {
    assert.ok(listed.has(file), `${file} is agent-facing but has no ledger entry`);
  }
  for (const file of AGENT_TEXT_SURFACE) {
    assert.ok(exists(file.path), `${file.path} is in the ledger but missing on disk`);
  }
});

test('each claim points at a real section and a real enforcement', TRIMMED, () => {
  for (const file of AGENT_TEXT_SURFACE) {
    const text = read(file.path);
    assert.ok(file.claims.length > 0, `${file.path} has no classified claims`);
    for (const claim of file.claims) {
      if (claim.section !== '*') {
        assert.ok(
          text.includes(claim.section),
          `${file.path} has no section "${claim.section}"; update the ledger with the edit`
        );
      }
      if (claim.classification === 'mechanically-enforceable') {
        assert.ok(
          claim.enforcedBy,
          `${file.path} "${claim.section}" claims enforcement with no target`
        );
        assert.ok(exists(claim.enforcedBy!), `${file.path} points at missing ${claim.enforcedBy}`);
      } else {
        assert.equal(
          claim.enforcedBy,
          undefined,
          `${file.path} "${claim.section}" is ${claim.classification} but names an enforcer`
        );
      }
      if (claim.removedMarker) {
        assert.ok(
          !text.includes(claim.removedMarker),
          `${file.path} still contains deleted text "${claim.removedMarker}"`
        );
      }
    }
    const counts = claimCounts(file);
    const accounted =
      counts['restates-code'] + counts['mechanically-enforceable'] + counts.judgment;
    assert.equal(accounted, file.claims.length);
  }
});

test('agent-facing files stay inside their byte budgets', TRIMMED, () => {
  for (const file of AGENT_TEXT_SURFACE) {
    const bytes = Buffer.byteLength(read(file.path));
    assert.ok(
      bytes <= file.budgetBytes,
      `${file.path} is ${bytes} bytes, over its ${file.budgetBytes}-byte budget`
    );
  }
});

test('root instructions carry no enforceable restatement', TRIMMED, () => {
  const root = AGENT_TEXT_SURFACE.find((file) => file.path === 'AGENTS.md');
  assert.ok(root, 'AGENTS.md is missing from the ledger');
  const judgement = root.claims.filter((claim) => claim.classification === 'judgment');
  assert.ok(judgement.length <= 1, 'root instructions accumulated judgement calls; move them out');
  assert.ok(
    Buffer.byteLength(read('AGENTS.md')) <= 400,
    'root instructions must stay a pointer, not a manual'
  );
});

test('deleted prose stays deleted', TRIMMED, () => {
  // The benchmark numbers live in DEFAULT_BENCHMARK_CONFIG; a doc copy drifted
  // before (see the earlier commit), so the absence is the regression test.
  const webgpu = read('docs/WEBGPU_AND_QUALITY.md');
  for (const marker of ['20 warm-up', '60 frames', '16.7', '24 ms', '22 ms']) {
    assert.ok(
      !webgpu.includes(marker),
      `docs/WEBGPU_AND_QUALITY.md restates ${marker}; read DEFAULT_BENCHMARK_CONFIG`
    );
  }
  const scripts = read('scripts/README.md');
  assert.ok(
    !/`pnpm qa:[a-z-]+`/.test(scripts),
    'scripts/README.md duplicates the package.json command table; pnpm run is the source'
  );
});
