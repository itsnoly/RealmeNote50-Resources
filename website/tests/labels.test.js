// The URL ids and the search names match the tabs. The data files exist.
// Run: node --test tests/labels.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('js/main.js');
const finder = read('js/modules/finder.js');

test('the URL ids follow the names: #boot-images and #ota-updates', () => {
  assert.match(main, /id: 'boot-images', title: 'Boot images'/);
  assert.match(main, /id: 'ota-updates', title: 'OTA updates'/);
  assert.match(main, /id: 'firmware', title: 'Firmware'/);
});

test('search results use the same names and ids as the tabs', () => {
  assert.match(finder, /page: 'boot-images',/);
  assert.match(finder, /page: 'ota-updates', pageTitle: 'OTA updates'/);
  assert.match(finder, /pageTitle: 'Boot images'/);
});

test('the data files are named boot-images.json and ota-updates.json, and they exist', () => {
  assert.match(main, /data\/boot-images\.json/);
  assert.match(main, /data\/ota-updates\.json/);
  for (const f of ['boot-images.json', 'firmware.json', 'ota-updates.json']) {
    assert.ok(existsSync(new URL(`../data/${f}`, import.meta.url)), f);
  }
});
