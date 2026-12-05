import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * The graphify plugin prepends its reminder to a shell command as
 * `echo "<reminder>" ; <cmd>`. A backtick or `$(` inside the reminder is
 * therefore executed by the user's shell, and `&&` breaks Windows PowerShell
 * 5.1. Those were comments in the file; they are assertions now.
 */

const ROOT = path.resolve(import.meta.dirname, '../..');
const plugin = fs.readFileSync(path.join(ROOT, '.opencode/plugins/graphify.js'), 'utf8');

const reminderMatch = /const REMINDER\s*=\s*'([^']*)'/.exec(plugin);
assert.ok(reminderMatch, 'graphify.js no longer declares a single-quoted REMINDER constant');
const reminder = reminderMatch[1];

test('graphify reminder cannot execute command substitution', () => {
  assert.ok(!reminder.includes('`'), 'backticks in the reminder run shell substitution');
  assert.ok(!reminder.includes('$('), '$(...) in the reminder runs shell substitution');
});

test('graphify reminder survives both shell dialects it is prepended to', () => {
  assert.ok(!reminder.includes('&&'), '&& breaks PowerShell 5.1 as a statement separator');
  assert.match(
    reminder,
    /;\s*$/,
    'the reminder must end with ;, not rely on the command separator'
  );
  assert.match(reminder, /^echo "/, 'the reminder is echoed, so it must open with echo "');
  assert.ok(
    reminder.trimEnd().endsWith('";') || reminder.trimEnd().endsWith('" ;'),
    'unterminated echo'
  );
});

test('graphify exports both OpenCode runtime entry points', () => {
  assert.match(plugin, /id:\s*`graphify-/, 'OpenCode 2 rejects duplicate plugin ids');
  assert.match(plugin, /async setup\(ctx\)/, 'OpenCode 2 entry point is missing');
  assert.match(plugin, /async server\(\{ directory \}\)/, 'OpenCode 1 entry point is missing');
  assert.match(plugin, /tool\.hook\("execute\.before"/, 'OpenCode 2 hook is missing');
  assert.match(plugin, /"tool\.execute\.before"/, 'OpenCode 1 hook is missing');
});
