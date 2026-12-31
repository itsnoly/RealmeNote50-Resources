// The names people see, and the URLs they use. The data files keep their names in data/ (see the test below).
// Run: node --test tests/labels.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const main = read('js/main.js');
const finder = read('js/modules/finder.js');

test('the tabs are named Boot images, Firmware and OTA updates', () => {
  assert.match(main, /title: 'Boot images'/);
  assert.match(main, /title: 'Firmware'/);
  assert.match(main, /title: 'OTA updates'/);
});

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

test('the empty message for OTA updates uses the new name', () => {
  assert.match(main, /No OTA updates match this filter\./);
});

test('the old names are gone from the code the page runs', () => {
  for (const [file, src] of [['main.js', main], ['finder.js', finder]]) {
    assert.doesNotMatch(src, /Boot & Recovery|OTA Packages|No OTA packages/, file);
  }
});

test('the data files are named boot-images.json and ota-updates.json, and they exist', () => {
  assert.match(main, /data\/boot-images\.json/);
  assert.match(main, /data\/ota-updates\.json/);
  assert.doesNotMatch(main, /boot-recovery\.json|ota-packages\.json/);
  for (const f of ['boot-images.json', 'firmware.json', 'ota-updates.json']) {
    assert.ok(existsSync(new URL(`../data/${f}`, import.meta.url)), f);
  }
});

test('an old hash typed on a page that is already open is rewritten to the new name', () => {
  assert.match(main, /const wanted = buildHash\(targetId, filter\);/);
  assert.match(main, /history\.replaceState\(null, '', wanted\)/);
});
