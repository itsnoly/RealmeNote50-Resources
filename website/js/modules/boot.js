// Boot images page (file: boot-images.json): builds version cards. No DOM.
import { escapeHtml } from './text.js';
import { renderGroups } from './cards.js';
import { shaDialogModel } from './sha-dialog.js';

// Expected shape: { versions: [{ version, region, android, boot, vendor_boot, note?, hashes? }] }
// filter.android and filter.region use 'all' to mean no filter.
export function renderBootCards(data, filter = { android: 'all', region: 'all' }) {
  return renderGroups(data.versions, filter, bootCard, 'No versions match this filter.');
}

function bootCard(v) {
  const sha = shaDialogModel(v);
  return `
        <div class="ver-card" data-region="${escapeHtml(v.region)}" data-version="${escapeHtml(v.version)}">
          <div class="ver-head">
            <span class="ver-num">${escapeHtml(v.version)}${v.note ? `<span class="ver-note">${escapeHtml(v.note)}</span>` : ''}</span>
            <span class="ver-tools">${sha ? shaButton(v.version, sha) : ''}<span class="ver-region" data-region="${escapeHtml(v.region)}">${escapeHtml(v.region)}</span></span>
          </div>
          <div class="ver-actions">
            <a class="dl-btn" href="${escapeHtml(v.boot)}" data-download>boot.zip</a>
            <a class="dl-btn" href="${escapeHtml(v.vendor_boot)}" data-download>vendor_boot.zip</a>
          </div>
        </div>`;
}

// Opens the SHA-256 dialog. The dialog's data sits in the attribute, not in the visible text.
function shaButton(version, model) {
  return `<button type="button" class="sha-btn" data-sha-open data-sha="${escapeHtml(JSON.stringify(model))}" aria-label="Show SHA-256 for ${escapeHtml(version)}" title="SHA-256">${FINGERPRINT_ICON}</button>`;
}

// Fingerprint icon from Lucide (https://lucide.dev), ISC license:
// Copyright (c) 2026 Lucide Icons and Contributors. Permission to use, copy, modify, and/or distribute
// this software for any purpose with or without fee is granted, provided the copyright notice appears in all copies.
// A fingerprint, not a shield: a shield would promise the file is safe, which a hash does not prove.
const FINGERPRINT_ICON =
  '<svg data-icon="fingerprint" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/>' +
  '<path d="M14 13.12c0 2.38 0 6.38-1 8.88"/>' +
  '<path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/>' +
  '<path d="M2 12a10 10 0 0 1 18-6"/>' +
  '<path d="M2 16h.01"/>' +
  '<path d="M21.8 16c.2-2 .131-5.354 0-6"/>' +
  '<path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/>' +
  '<path d="M8.65 22c.21-.66.45-1.32.57-2"/>' +
  '<path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>' +
  '</svg>';
