// Shared card layout: filters items, groups them by Android (newest first), and wraps each group. No DOM.
import { escapeHtml } from './text.js';

// items: objects with region and android. filter.android and filter.region use 'all' to mean no filter.
// cardHtml(item) returns the HTML of one card.
export function renderGroups(items, filter, cardHtml, emptyText) {
  const list = items.filter(
    (it) =>
      (filter.android === 'all' || it.android === filter.android) &&
      (filter.region === 'all' || it.region === filter.region)
  );
  if (!list.length) return `<p class="empty">${escapeHtml(emptyText)}</p>`;

  const groups = {};
  for (const it of list) (groups[it.android] ||= []).push(it);

  // Object keys are strings: sort them as numbers, newest Android first.
  return Object.keys(groups)
    .sort((a, b) => Number(b) - Number(a))
    .map(
      (android) => `
      <section class="ver-group" data-android="${escapeHtml(android)}">
        <h2>Android ${escapeHtml(android)} <span class="count">${groups[android].length}</span></h2>
        <div class="ver-grid">${groups[android].map(cardHtml).join('')}</div>
      </section>`
    )
    .join('');
}
