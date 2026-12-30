// The loading state is one large progress bar, not the three small grey skeleton lines.
// Run: node --test tests/loading.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync(new URL('../js/modules/view.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

test('the loading state no longer uses skeleton lines', () => {
  assert.doesNotMatch(view, /class=\\?"skeleton/);
  assert.doesNotMatch(css, /\.skeleton\s*\{/);
});

test('the loading state is an accessible progress bar', () => {
  assert.match(view, /role=\\?"progressbar\\?"/);
  assert.match(view, /aria-label=\\?"[^"\\]*[Ll]oading/);
});

test('the progress bar is large and animated', () => {
  const bar = css.match(/\.loading\s*\{[^}]*\}/);
  assert.ok(bar, 'a .loading rule must exist');
  assert.match(bar[0], /height:\s*(\d+)px/);
  const height = parseInt(bar[0].match(/height:\s*(\d+)px/)[1], 10);
  assert.ok(height >= 8, `height ${height}px is too thin, expected at least 8px`);
  assert.match(css, /@keyframes\s+loading-slide/);
});
