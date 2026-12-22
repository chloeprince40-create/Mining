import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function rule(id) {
  const m = html.match(new RegExp('#' + id + '\\{[^}]*\\}'));
  return m ? m[0] : '';
}

test('tutorial prompt never covers the board with a tap-blocking box', () => {
  const r = rule('tutorialPrompt');
  assert.ok(r, '#tutorialPrompt rule is missing');
  assert.match(r, /pointer-events:\s*none/, 'taps must pass through the prompt');
  assert.match(r, /height:\s*auto/, 'height must fit the text');
  assert.doesNotMatch(r, /bottom:\s*\d/, 'top is set in JS, so a bottom offset stretches the box');
});
