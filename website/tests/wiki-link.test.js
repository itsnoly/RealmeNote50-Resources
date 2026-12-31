// The top bar links to the project wiki on GitHub, with an icon that follows the light and dark themes.
// Run: node --test tests/wiki-link.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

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

test('the GitHub icon is saved in assets as an SVG', () => {
  assert.ok(existsSync(new URL('assets/github-mark.svg', root)));
  assert.match(read('assets/github-mark.svg'), /<svg[\s\S]*<path/);
});

test('the icon takes the theme text colour, so it works in light and dark', () => {
  const css = read('style.css');
  assert.match(css, /\.wiki-icon\s*\{[^}]*background-color:\s*var\(--text-main\)/);
  assert.match(css, /\.wiki-icon\s*\{[^}]*github-mark\.svg/);
});

test('on phones the word "Wiki" is hidden, the icon stays', () => {
  const css = read('style.css');
  assert.match(css, /@media \(max-width: 600px\)[\s\S]*?\.wiki-text\s*\{[^}]*(position:\s*absolute|clip)/);
});
