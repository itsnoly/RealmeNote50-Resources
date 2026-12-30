// The stylesheet sits next to index.html, in the project root.
// Run: node --test tests/layout.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);

test('style.css is in the project root, next to index.html', () => {
  assert.ok(existsSync(new URL('style.css', root)), 'style.css must be at the root');
});

test('index.html links to style.css from the root', () => {
  const html = readFileSync(new URL('index.html', root), 'utf8');
  assert.match(html, /<link rel="stylesheet" href="style\.css"/);
  assert.doesNotMatch(html, /href="css\/style\.css"/);
});

test('the old css/ folder is gone', () => {
  assert.ok(!existsSync(new URL('css/', root)), 'css/ should no longer exist');
});
