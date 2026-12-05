#!/usr/bin/env node
/**
 * Print the agent-text inventory: bytes, claim classification and enforcement
 * target for every file an agent can read before acting.
 *
 *   node scripts/audit-agent-text.mjs          # markdown table
 *   node scripts/audit-agent-text.mjs --json   # machine-readable
 *   node scripts/audit-agent-text.mjs --check  # exit 1 on budget/enforcer drift
 */
import fs from 'node:fs';
import path from 'node:path';
import { AGENT_TEXT_SURFACE, claimCounts } from '../src/lib/agentTextInventory.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = new Set(process.argv.slice(2));

const rows = AGENT_TEXT_SURFACE.map((file) => {
  const abs = path.join(ROOT, file.path);
  const exists = fs.existsSync(abs);
  const bytes = exists ? Buffer.byteLength(fs.readFileSync(abs, 'utf8')) : 0;
  const counts = claimCounts(file);
  return {
    path: file.path,
    kind: file.kind,
    bytes,
    budget: file.budgetBytes,
    overBudget: bytes > file.budgetBytes,
    claims: file.claims.length,
    restatesCode: counts['restates-code'],
    enforceable: counts['mechanically-enforceable'],
    judgment: counts.judgment,
    enforcers: [...new Set(file.claims.map((claim) => claim.enforcedBy).filter(Boolean))],
    missing: [file.path, ...file.claims.map((claim) => claim.enforcedBy).filter(Boolean)].filter(
      (target) => !fs.existsSync(path.join(ROOT, target))
    ),
  };
});

if (args.has('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const totals = rows.reduce(
    (acc, row) => ({
      bytes: acc.bytes + row.bytes,
      claims: acc.claims + row.claims,
      restatesCode: acc.restatesCode + row.restatesCode,
      enforceable: acc.enforceable + row.enforceable,
      judgment: acc.judgment + row.judgment,
    }),
    { bytes: 0, claims: 0, restatesCode: 0, enforceable: 0, judgment: 0 }
  );

  console.log('| file | kind | bytes | budget | claims | restates | enforceable | judgment |');
  console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const row of rows.sort((a, b) => b.bytes - a.bytes)) {
    console.log(
      `| ${row.path} | ${row.kind} | ${row.bytes} | ${row.budget} | ${row.claims} | ${row.restatesCode} | ${row.enforceable} | ${row.judgment} |`
    );
  }
  console.log(
    `\ntotal: ${totals.bytes} bytes, ${totals.claims} claims — ${totals.restatesCode} deleted restatements, ${totals.enforceable} enforceable, ${totals.judgment} judgement`
  );
}

const failures = rows.filter((row) => row.missing.length > 0 || row.overBudget);
if (args.has('--check')) {
  for (const row of failures) {
    if (row.overBudget) console.error(`${row.path}: ${row.bytes} > ${row.budget} bytes`);
    for (const target of row.missing) console.error(`${row.path}: missing ${target}`);
  }
  if (failures.length > 0) process.exit(1);
}
