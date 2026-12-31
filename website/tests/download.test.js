// Downloads save the file in place: no new tab, and the page does not change.
// Run: node --test tests/download.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { downloadInBackground } from '../js/modules/download.js';
import { renderBootCards } from '../js/modules/boot.js';
import { renderFirmwareCards } from '../js/modules/firmware.js';

const ALL = { android: 'all', region: 'all' };

test('a download starts in a hidden frame, and the page keeps its place', () => {
  const appended = [];
  const doc = {
    createElement: () => ({ setAttribute() {}, remove() {} }),
    body: { append: (el) => appended.push(el) },
  };
  const frame = downloadInBackground('https://example.test/boot.zip', doc, 0);
  assert.equal(frame.src, 'https://example.test/boot.zip');
  assert.equal(frame.hidden, true);
  assert.equal(appended[0], frame);
});

test('the boot.zip and vendor_boot.zip links do not open a new tab', () => {
  const html = renderBootCards({
    versions: [{ version: 'H.10', region: 'Export', android: '15', boot: 'https://example.test/boot.zip', vendor_boot: 'https://example.test/vendor_boot.zip' }],
  }, ALL);
  assert.match(html, /<a class="dl-btn" href="https:\/\/example\.test\/boot\.zip" data-download>boot\.zip<\/a>/);
  assert.match(html, /data-download>vendor_boot\.zip<\/a>/);
  assert.ok(!html.includes('target="_blank"'));
});

test('the firmware and OTA Download links do not open a new tab', () => {
  const html = renderFirmwareCards({
    firmware: [{ version: 'H.10', region: 'Export', android: '15', release: 'x', patch: 'y', size: '5 GB', url: 'https://example.test/ota.zip' }],
  }, ALL);
  assert.match(html, /<a class="dl-btn" href="https:\/\/example\.test\/ota\.zip" data-download>Download<\/a>/);
  assert.ok(!html.includes('target="_blank"'));
});

test('main.js saves [data-download] links in place instead of following them', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /closest\('\[data-download\]'\)/);
  assert.match(main, /downloadInBackground\(download\.href\)/);
  assert.match(main, /e\.preventDefault\(\)/);
});

test('the wiki link still opens in a new tab, on purpose', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<a class="wiki-link"[^>]*target="_blank"/);
});
