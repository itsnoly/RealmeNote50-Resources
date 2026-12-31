// Tests for the pure functions (no browser). Run: node --test tests/pure.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../js/modules/text.js';
import { buildIndex, searchVersions } from '../js/modules/finder.js';
import { renderGroups } from '../js/modules/cards.js';

// ---- text.js
test('escapeHtml escapes dangerous characters', () => {
  assert.equal(escapeHtml('<b>"a" & \'b\'</b>'), '&lt;b&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/b&gt;');
});

// ---- finder.js (search)
const ITEMS = [
  { page: 'boot-images', pageTitle: 'Boot images', version: 'H.10', region: 'Export', android: '15' },
  { page: 'firmware', pageTitle: 'Firmware', version: 'H.1', region: 'GDPR', android: '15' },
  { page: 'firmware', pageTitle: 'Firmware', version: 'C.78', region: 'Export', android: '14' },
  { page: 'boot-images', pageTitle: 'Boot images', version: 'A.12', region: 'GDPR', android: '13' },
];
const versions = (list) => list.map((r) => r.version);

test('an exact version ranks above a version that only starts with the query', () => {
  // "H.1" is an exact match for H.1 and only a prefix of H.10
  assert.deepEqual(versions(searchVersions(ITEMS, 'H.1')), ['H.1', 'H.10']);
});

test('the query ignores dots, spaces and case', () => {
  assert.deepEqual(versions(searchVersions(ITEMS, 'h10')), ['H.10']);
  assert.deepEqual(versions(searchVersions(ITEMS, 'c 78')), ['C.78']);
});

test('a number matches the Android version', () => {
  assert.deepEqual(versions(searchVersions(ITEMS, '14')), ['C.78']);
});

test('a region name matches, newest Android first', () => {
  assert.deepEqual(versions(searchVersions(ITEMS, 'gdpr')), ['H.1', 'A.12']);
});

test('an empty query returns nothing', () => {
  assert.deepEqual(searchVersions(ITEMS, '   '), []);
});

test('buildIndex lists boot, firmware and OTA versions with their page', () => {
  const index = buildIndex({
    boot: { versions: [{ version: 'H.10', region: 'Export', android: '15' }] },
    firmware: { firmware: [{ version: 'C.78', region: 'Export', android: '14' }] },
    ota: { packages: [{ version: 'H.11', region: 'GDPR', android: '15' }] },
  });
  assert.deepEqual(
    index.map((i) => [i.page, i.version, i.pageTitle]),
    [['boot-images', 'H.10', 'Boot images'], ['firmware', 'C.78', 'Firmware'], ['ota-updates', 'H.11', 'OTA updates']]
  );
});

// ---- cards.js (filter and group)
const CARDS = [
  { version: 'H.10', region: 'Export', android: '15' },
  { version: 'H.1', region: 'GDPR', android: '15' },
  { version: 'C.78', region: 'Export', android: '14' },
];
const card = (c) => `<i>${c.version}</i>`;

test('groups are ordered newest Android first, with a count', () => {
  const html = renderGroups(CARDS, { android: 'all', region: 'all' }, card, 'none');
  assert.ok(html.indexOf('Android 15') < html.indexOf('Android 14'));
  assert.ok(html.includes('<span class="count">2</span>'));
});

test('the region filter hides the other region', () => {
  const html = renderGroups(CARDS, { android: 'all', region: 'GDPR' }, card, 'none');
  assert.ok(html.includes('<i>H.1</i>'));
  assert.ok(!html.includes('H.10'));
  assert.ok(!html.includes('C.78'));
});

test('an empty filter shows the given message, escaped', () => {
  const html = renderGroups(CARDS, { android: '12', region: 'all' }, card, 'No <b>match</b>');
  assert.equal(html, '<p class="empty">No &lt;b&gt;match&lt;/b&gt;</p>');
});

// ---- route.js (page and filter in the URL)
import { parseHash, buildHash } from '../js/modules/route.js';
const PAGE_IDS = ['boot-images', 'firmware', 'ota-updates'];

test('parseHash reads the page and the filter from the hash', () => {
  assert.deepEqual(parseHash('#firmware?android=14&region=GDPR', PAGE_IDS), {
    id: 'firmware',
    filter: { android: '14', region: 'GDPR' },
  });
});

test('parseHash without a filter means all', () => {
  assert.deepEqual(parseHash('#ota-packages', PAGE_IDS), {
    id: 'ota-updates',
    filter: { android: 'all', region: 'all' },
  });
});

test('parseHash ignores an unknown page and unknown filter values', () => {
  assert.deepEqual(parseHash('#nope?android=12&region=Mars', PAGE_IDS), {
    id: null,
    filter: { android: 'all', region: 'all' },
  });
  assert.equal(parseHash('', PAGE_IDS).id, null);
});

test('buildHash leaves out filters that are set to all', () => {
  assert.equal(buildHash('firmware', { android: 'all', region: 'all' }), '#firmware');
  assert.equal(buildHash('firmware', { android: '15', region: 'all' }), '#firmware?android=15');
});

test('buildHash and parseHash give back the same page and filter', () => {
  const filter = { android: '13', region: 'Export' };
  assert.deepEqual(parseHash(buildHash('boot-images', filter), PAGE_IDS), { id: 'boot-images', filter });
});

test('an old link (#boot-recovery, #ota-packages) opens the renamed page and keeps its filter', () => {
  assert.deepEqual(parseHash('#boot-recovery?android=14', PAGE_IDS), {
    id: 'boot-images',
    filter: { android: '14', region: 'all' },
  });
  assert.equal(parseHash('#ota-packages', PAGE_IDS).id, 'ota-updates');
});
