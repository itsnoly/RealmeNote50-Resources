// The top bar links to the project wiki on GitHub, in a new tab.
// Run: node --test tests/wiki-link.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const WIKI = 'https://github.com/itsnoly/RealmeNote50-Resources/wiki';

test('the top bar has a link to the project wiki', () => {
  const header = read('index.html').match(/<header class="topbar">[\s\S]*?<\/header>/);
  assert.ok(header, 'the topbar must exist');
  assert.match(header[0], new RegExp(`<a class="wiki-link" href="${WIKI.replace(/[/.]/g, '\\$&')}"`));
});

test('the wiki link opens in a new tab, safely', () => {
  const link = read('index.html').match(/<a class="wiki-link"[^>]*>/);
  assert.ok(link, 'the wiki link must exist');
  assert.match(link[0], /target="_blank"/);
  assert.match(link[0], /rel="noopener noreferrer"/);
  assert.match(link[0], /aria-label="[^"]*[Ww]iki/);
});
