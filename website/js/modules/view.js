// DOM layer: draws and reads elements only. No data fetching, no state.
import { escapeHtml } from './text.js';

// Shown while a page's data loads: one indeterminate bar.
const LOADING_HTML =
  '<div class="loading" role="progressbar" aria-label="Loading versions" aria-busy="true"><div class="loading-bar"></div></div>';
const BACK_TOP_AFTER_PX = 300;

export function getDom() {
  const $ = (id) => document.getElementById(id);
  return {
    navList: $('navList'),
    wikiCard: $('wikiCard'),
    wikiBody: $('wikiBody'),
    resultsBar: $('resultsBar'),
    resultsCount: $('resultsCount'),
    jumpNav: $('jumpNav'),
    clearFilters: $('clearFilters'),
    backTop: $('backTop'),
    searchInput: $('searchInput'),
    searchClear: $('searchClear'),
    searchKbd: $('searchKbd'),
    searchWrap: $('searchWrap'),
    searchPanel: $('searchPanel'),
    searchMeta: $('searchMeta'),
    searchList: $('searchList'),
    androidSeg: $('androidSeg'),
    regionSeg: $('regionSeg'),
    helpBtn: $('helpBtn'),
    filterHelp: $('filterHelp'),
    shaDialog: $('shaDialog'),
    shaTitle: $('shaTitle'),
    shaFiles: $('shaFiles'),
  };
}

export function showLoading(dom) {
  dom.wikiBody.innerHTML = LOADING_HTML;
}

// Error message with a Try again button. main.js listens for the click.
export function showError(dom, pageId) {
  dom.wikiBody.innerHTML =
    '<div class="error-box">' +
    '<p><strong>This page could not be loaded.</strong></p>' +
    '<p>Check your internet connection and try again.</p>' +
    `<button class="retry-btn" type="button" data-retry="${escapeHtml(pageId)}">Try again</button>` +
    '</div>';
}

// Fills the SHA-256 dialog with one version's files. main.js opens it.
export function fillShaDialog(dom, model) {
  dom.shaTitle.textContent = model.title;
  dom.shaFiles.innerHTML = model.files.map(shaFileHtml).join('');
}

function shaFileHtml(f) {
  const sha = escapeHtml(f.sha256);
  const name = escapeHtml(f.name);
  return `
      <div class="sha-file">
        <div class="sha-file-head"><span>${name} <span class="sha-zip">in ${escapeHtml(f.zip)}</span></span><span class="sha-size">${escapeHtml(f.size)}</span></div>
        <div class="sha-value-row">
          <code class="sha-value">${sha}</code>
          <button type="button" class="copy-btn" data-copy="${sha}" aria-label="Copy the SHA-256 of ${name}">Copy</button>
        </div>
      </div>`;
}

export function renderBody(dom, html) {
  dom.wikiBody.innerHTML = html;
}

// Tabs are real links, so they can open in a new tab or be copied.
export function renderNav(dom, pages, currentId, hrefFor) {
  dom.navList.innerHTML = pages
    .map((p) => {
      const active = p.id === currentId;
      return `<a class="nav-item ${active ? 'active' : ''}" href="${escapeHtml(hrefFor(p.id))}"${active ? ' aria-current="page"' : ''}>${escapeHtml(p.title)}</a>`;
    })
    .join('');
}

export function setFilterUI(dom, filter) {
  dom.androidSeg.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.android === filter.android;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  dom.regionSeg.querySelectorAll('button[data-region]').forEach((b) => {
    const on = b.dataset.region === filter.region;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}

export function toggleFilterHelp(dom) {
  dom.filterHelp.hidden = !dom.filterHelp.hidden;
  dom.helpBtn.setAttribute('aria-expanded', String(!dom.filterHelp.hidden));
}

export function hideFilterHelp(dom) {
  dom.filterHelp.hidden = true;
  dom.helpBtn.setAttribute('aria-expanded', 'false');
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Search combobox: aria-activedescendant names the active option; the list is a listbox for screen readers.
export function showSearch(dom, query, items, active) {
  const q = query.trim();
  dom.searchClear.style.display = q ? 'flex' : 'none';
  dom.searchKbd.style.display = q ? 'none' : 'block';
  dom.searchPanel.hidden = !q;
  dom.searchMeta.textContent = !q
    ? ''
    : items.length
      ? plural(items.length, 'result')
      : `No version matches "${q}"`;
  dom.searchList.innerHTML = items
    .map(
      (it, i) => `
        <li class="search-item ${i === active ? 'active' : ''}" id="search-option-${i}" role="option" aria-selected="${i === active}" data-index="${i}">
          <span class="si-ver">${escapeHtml(it.version)}</span>
          <span class="ver-region" data-region="${escapeHtml(it.region)}">${escapeHtml(it.region)}</span>
          <span class="si-android">Android ${escapeHtml(it.android)}</span>
          <span class="si-page">${escapeHtml(it.pageTitle)}</span>
        </li>`
    )
    .join('');
  const open = !dom.searchPanel.hidden;
  dom.searchInput.setAttribute('aria-expanded', String(open));
  // Name the active option only while the list is open and has a result.
  if (open && items.length && active >= 0) dom.searchInput.setAttribute('aria-activedescendant', `search-option-${active}`);
  else dom.searchInput.removeAttribute('aria-activedescendant');
}

export function closeSearchPanel(dom) {
  dom.searchPanel.hidden = true;
  dom.searchInput.setAttribute('aria-expanded', 'false');
  dom.searchInput.removeAttribute('aria-activedescendant');
}

// After opening a search result, scroll to its card and flash it briefly.
export function flashVersion(dom, version) {
  const card = [...dom.wikiBody.querySelectorAll('[data-version]')].find((el) => el.dataset.version === version);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('hit');
  setTimeout(() => card.classList.remove('hit'), 1600);
}

// Results bar above the list. info = null hides it (page loading or failed).
export function updateResults(dom, info) {
  if (!info) {
    dom.resultsBar.hidden = true;
    return;
  }
  const { shown, total, filtered, groups } = info;
  dom.resultsBar.hidden = false;
  dom.resultsCount.textContent = filtered ? `${shown} of ${plural(total, 'version')}` : plural(total, 'version');

  // Jump links only help when the list has more than one Android group.
  const showJump = groups.length > 1;
  dom.jumpNav.hidden = !showJump;
  dom.jumpNav.innerHTML = showJump
    ? '<span class="jump-label">Jump to Android</span>' +
      groups.map((a) => `<button type="button" class="jump-btn" data-jump="${escapeHtml(a)}">${escapeHtml(a)}</button>`).join('')
    : '';
  dom.clearFilters.hidden = !filtered;
  updateBackTop(dom);
}

// Show Back-to-top once the list has scrolled past BACK_TOP_AFTER_PX.
export function updateBackTop(dom) {
  dom.backTop.hidden = dom.wikiCard.scrollTop < BACK_TOP_AFTER_PX;
}

// Scrolls the list, not the page, so the group sits just under the results bar.
export function scrollToGroup(dom, android) {
  const group = dom.wikiBody.querySelector(`.ver-group[data-android="${android}"]`);
  if (!group) return;
  const card = dom.wikiCard;
  // Offset by the results bar's height, so the group is not hidden under it.
  const barH = dom.resultsBar.hidden ? 0 : dom.resultsBar.offsetHeight;
  const top = group.getBoundingClientRect().top - card.getBoundingClientRect().top + card.scrollTop - barH - 8;
  card.scrollTo({ top, behavior: 'smooth' });
}

export function scrollListToTop(dom) {
  dom.wikiCard.scrollTo({ top: 0, behavior: 'smooth' });
}
