// The header shows the bare mark (no tile). The browser tab uses a separate favicon, which keeps the tile.
// Run: node --test tests/logo.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('the header uses logo.svg, and the browser tab uses favicon.svg', () => {
  const html = read('index.html');
  assert.match(html, /<img class="brand-mark" src="assets\/logo\.svg"/);
  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="assets\/favicon\.svg"/);
});

test('logo.svg is the bare mark: no tile behind the circles', () => {
  assert.doesNotMatch(read('assets/logo.svg'), /class="tile"/);
});

test('logo.svg keeps the two circles, in the theme colours', () => {
  const svg = read('assets/logo.svg');
  assert.match(svg, /<circle class="export"/);
  assert.match(svg, /<circle class="gdpr"/);
  assert.match(svg, /@media \(prefers-color-scheme: light\)/);
});

test('favicon.svg exists and keeps the tile, so it stays visible in the tab', () => {
  assert.ok(existsSync(new URL('assets/favicon.svg', root)));
  const svg = read('assets/favicon.svg');
  assert.match(svg, /class="tile"/);
  assert.match(svg, /<circle class="export"/);
  assert.match(svg, /<circle class="gdpr"/);
});

test('the bare mark is cropped to the circles, so it fills its header slot', () => {
  const m = read('assets/logo.svg').match(/viewBox="([\d.\s-]+)"/);
  assert.ok(m, 'viewBox must exist');
  const [, , width] = m[1].trim().split(/\s+/).map(Number);
  assert.ok(width <= 70, `viewBox is ${width} wide, expected the circles only (about 62)`);
});
