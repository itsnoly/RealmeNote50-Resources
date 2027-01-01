// The boot cards keep their layout. One icon per card opens a dialog with the sha256 of its images.
// Run: node --test tests/hashes.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatBytes } from '../js/modules/text.js';
import { renderBootCards } from '../js/modules/boot.js';
import { shaDialogModel } from '../js/modules/sha-dialog.js';
import { copyText } from '../js/modules/clipboard.js';

const ALL = { android: 'all', region: 'all' };
const SHA_BOOT = '111e56f8fdc15a6cdf75ceb3aadd7684dcff6fb87d24e6ca703f1c7586a273ed';
const SHA_VENDOR = '5dae8378f3fe55f0587e350cb3d2dd6ef7908c850c841fb9c383f5bbfdde2757';

const V_WITH_HASHES = {
  version: 'H.11', region: 'Export', android: '15',
  boot: 'https://example.test/boot.zip',
  vendor_boot: 'https://example.test/vendor_boot.zip',
  hashes: {
    boot: { sha256: SHA_BOOT, bytes: 67108864 },
    vendor_boot: { sha256: SHA_VENDOR, bytes: 104857600 },
  },
};
const V_NO_HASHES = {
  version: 'A.12', region: 'GDPR', android: '13',
  boot: 'https://example.test/b.zip', vendor_boot: 'https://example.test/v.zip',
};

// ---- formatBytes (text.js): binary units, one decimal only when needed
test('formatBytes shows whole MiB without decimals', () => {
  assert.equal(formatBytes(67108864), '64 MiB');
  assert.equal(formatBytes(104857600), '100 MiB');
});

test('formatBytes shows a decimal when the size is not a whole unit', () => {
  assert.equal(formatBytes(1536), '1.5 KiB');
  assert.equal(formatBytes(500), '500 B');
});

// ---- sha-dialog.js: the data the dialog shows. The hashes are of the .img inside each zip.
test('shaDialogModel lists both images with their sha256 and size', () => {
  assert.deepEqual(shaDialogModel(V_WITH_HASHES), {
    title: 'H.11 · Export',
    files: [
      { name: 'boot.img', zip: 'boot.zip', sha256: SHA_BOOT, size: '64 MiB' },
      { name: 'vendor_boot.img', zip: 'vendor_boot.zip', sha256: SHA_VENDOR, size: '100 MiB' },
    ],
  });
});

test('shaDialogModel is null for a version without hashes', () => {
  assert.equal(shaDialogModel(V_NO_HASHES), null);
});

// ---- the card: one icon in the header, and no hash printed as text
test('a version with hashes gets one SHA-256 icon button in its header', () => {
  const html = renderBootCards({ versions: [V_WITH_HASHES] }, ALL);
  const buttons = html.match(/<button type="button" class="sha-btn"[^>]*data-sha-open/g) || [];
  assert.equal(buttons.length, 1);
  assert.match(html, /aria-label="Show SHA-256 for H\.11"/);
});

test('the card prints no hash as text', () => {
  const html = renderBootCards({ versions: [V_WITH_HASHES] }, ALL);
  assert.ok(!/>[^<]*111e56f8/.test(html), 'a hash must not be printed as text on the card');
});

test('a version without hashes has no icon button', () => {
  const html = renderBootCards({ versions: [V_NO_HASHES] }, ALL);
  assert.ok(!html.includes('sha-btn'));
  assert.match(html, /data-download>boot\.zip<\/a>/);
});

test('the icon carries the dialog data, escaped like every other value', () => {
  const html = renderBootCards({
    versions: [{ ...V_WITH_HASHES, hashes: { boot: { sha256: '<img src=x>', bytes: 1 }, vendor_boot: { sha256: SHA_VENDOR, bytes: 1 } } }],
  }, ALL);
  assert.ok(!html.includes('<img src=x>'));
  assert.ok(html.includes('&lt;img src=x&gt;'));
});

// ---- the dialog markup and its text
test('index.html has a dialog with an explanation of the hash and a close button', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<dialog id="shaDialog"[^>]*aria-labelledby="shaTitle"/);
  assert.match(html, /<h2 id="shaTitle"/);
  assert.match(html, /<button[^>]*data-close[^>]*aria-label="Close"/);
  const intro = html.match(/<p class="sha-intro">([^<]*)<\/p>/);
  assert.ok(intro, 'missing the explanation paragraph');
  // The hashes are of the .img inside each zip, not of the zip the user downloads.
  assert.match(intro[1], /not the zip itself/);
  assert.match(intro[1], /Unzip first/);
  assert.match(intro[1], /does not prove the source is safe/);
  assert.ok(intro[1].length <= 260, `explanation too long: ${intro[1].length} characters`);
});

// ---- copy: uses the clipboard API, reports success or failure
test('copyText writes the text to the clipboard and returns true', async () => {
  let written = null;
  const nav = { clipboard: { writeText: async (t) => { written = t; } } };
  assert.equal(await copyText(SHA_BOOT, nav), true);
  assert.equal(written, SHA_BOOT);
});

test('copyText returns false when the clipboard is not available', async () => {
  assert.equal(await copyText(SHA_BOOT, {}), false);
});

test('copyText returns false when the clipboard refuses the write', async () => {
  const nav = { clipboard: { writeText: async () => { throw new Error('denied'); } } };
  assert.equal(await copyText(SHA_BOOT, nav), false);
});

// ---- wiring
test('main.js opens the dialog from the icon and copies from its buttons', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /\[data-sha-open\]/);
  assert.match(main, /showModal\(\)/);
  assert.match(main, /\[data-copy\]/);
  assert.match(main, /copyText/);
});
