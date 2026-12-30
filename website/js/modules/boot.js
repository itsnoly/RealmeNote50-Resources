// Boot & Recovery page: builds version cards from data/boot-recovery.json. No DOM.
import { escapeHtml } from './text.js';
import { renderGroups } from './cards.js';

// Expected shape: { versions: [{ version, region, android, boot, vendor_boot }] }
// filter.android and filter.region use 'all' to mean no filter.
export function renderBootCards(data, filter = { android: 'all', region: 'all' }) {
  return renderGroups(data.versions, filter, bootCard, 'No versions match this filter.');
}

function bootCard(v) {
  return `
        <div class="ver-card" data-region="${escapeHtml(v.region)}" data-version="${escapeHtml(v.version)}">
          <div class="ver-head">
            <span class="ver-num">${escapeHtml(v.version)}${v.note ? `<span class="ver-note">${escapeHtml(v.note)}</span>` : ''}</span>
            <span class="ver-region" data-region="${escapeHtml(v.region)}">${escapeHtml(v.region)}</span>
          </div>
          <div class="ver-actions">
            <a class="dl-btn" href="${escapeHtml(v.boot)}" target="_blank" rel="noopener noreferrer">boot.zip</a>
            <a class="dl-btn" href="${escapeHtml(v.vendor_boot)}" target="_blank" rel="noopener noreferrer">vendor_boot.zip</a>
          </div>
        </div>`;
}
