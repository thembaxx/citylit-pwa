import assert from 'node:assert/strict';
import test from 'node:test';
import { isTransientImportError, retryImport } from './retryImport.ts';

test('retryImport recovers from transient dynamic module fetch errors', async () => {
  let calls = 0;
  const result = await retryImport(
    async () => {
      calls += 1;
      if (calls < 3) {
        throw new TypeError(
          'Failed to fetch dynamically imported module: https://example.com/src/three/placesScene.ts'
        );
      }
      return { ok: true };
    },
    { retries: 3, baseDelayMs: 1 }
  );

  assert.equal(calls, 3);
  assert.deepEqual(result, { ok: true });
});

test('retryImport immediately rethrows non-transient module errors', async () => {
  let calls = 0;
  await assert.rejects(
    retryImport(
      async () => {
        calls += 1;
        throw new SyntaxError('Unexpected token');
      },
      { retries: 3, baseDelayMs: 1 }
    ),
    SyntaxError
  );
  assert.equal(calls, 1);
  assert.equal(
    isTransientImportError(new TypeError('Failed to fetch dynamically imported module: foo')),
    true
  );
  assert.equal(isTransientImportError(new SyntaxError('Unexpected token')), false);
});
