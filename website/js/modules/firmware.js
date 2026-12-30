// Firmware page: builds firmware cards from data/firmware.json. No DOM.
import { escapeHtml } from './text.js';
import { renderGroups } from './cards.js';

// Expected shape: { firmware: [{ version, region, android, release, patch, size, note, url }] }
// filter.android and filter.region use 'all' to mean no filter.
export function renderFirmwareCards(data, filter = { android: 'all', region: 'all' }, emptyText = 'No firmware matches this filter.') {
  return renderGroups(data.firmware, filter, firmwareCard, emptyText);
}

function firmwareCard(f) {
  const note = f.note ? `<span class="ver-note">${escapeHtml(f.note)}</span>` : '';
  return `
        <div class="ver-card" data-region="${escapeHtml(f.region)}" data-version="${escapeHtml(f.version)}">
          <div class="ver-head">
            <span class="ver-num">${escapeHtml(f.version)}${note}</span>
            <span class="ver-region" data-region="${escapeHtml(f.region)}">${escapeHtml(f.region)}</span>
          </div>
          <dl class="ver-meta">
            <div><dt>Release</dt><dd>${escapeHtml(f.release)}</dd></div>
            <div><dt>Patch</dt><dd>${escapeHtml(f.patch)}</dd></div>
            <div><dt>Size</dt><dd>${escapeHtml(f.size)}</dd></div>
          </dl>
          <div class="ver-actions">
            <a class="dl-btn" href="${escapeHtml(f.url)}" target="_blank" rel="noopener noreferrer">Download</a>
          </div>
        </div>`;
}
