// Entry point: loads the data, wires up events, and draws the screen.
import { fetchPageData } from './modules/pages.js';
import { renderBootCards } from './modules/boot.js';
import { renderFirmwareCards } from './modules/firmware.js';
import { buildIndex, searchVersions } from './modules/finder.js';
import { parseHash, buildHash } from './modules/route.js';
import * as view from './modules/view.js';

const SEARCH_DEBOUNCE_MS = 120;

// Menu pages, in order. The first one opens when the URL names no valid page.
// items(data) returns a page's version list. Used for the count.
const PAGES = [
  { id: 'boot-recovery', title: 'Boot & Recovery', url: './data/boot-recovery.json', items: (d) => d.versions },
  { id: 'firmware', title: 'Firmware', url: './data/firmware.json', items: (d) => d.firmware },
  { id: 'ota-packages', title: 'OTA Packages', url: './data/ota-packages.json', items: (d) => d.packages },
];
// Each page is JSON drawn as cards. OTA packages reuse the firmware card layout.
const PAGE_RENDERERS = {
  'boot-recovery': renderBootCards,
  firmware: renderFirmwareCards,
  'ota-packages': (data, filter) =>
    renderFirmwareCards({ firmware: data.packages }, filter, 'No OTA packages match this filter.'),
};

const NO_FILTER = { android: 'all', region: 'all' };

// All mutable UI state. Kept at module level so every function shares it.
const state = {
  pages: PAGES,
  dataById: {},
  currentId: null,
  filter: { ...NO_FILTER },
  index: [],
  results: [],
  active: -1,
};

const dom = view.getDom();
const PAGE_IDS = PAGES.map((p) => p.id);

function pageById(id) {
  return state.pages.find((p) => p.id === id) || state.pages[0];
}

// True when an Android or region filter is active.
const isFiltered = (f) => f.android !== 'all' || f.region !== 'all';

// URL for a page with the current filter. Used as the tab link.
const hashFor = (id) => buildHash(id, state.filter);

function renderCurrentPage() {
  view.renderNav(dom, state.pages, state.currentId, hashFor);
  const text = state.dataById[state.currentId];
  if (text === undefined) {
    view.updateResults(dom, null);
    return;
  }
  const page = pageById(state.currentId);
  const data = JSON.parse(text);
  view.renderBody(dom, PAGE_RENDERERS[page.id](data, state.filter));
  view.setFilterUI(dom, state.filter);
  view.updateResults(dom, {
    shown: dom.wikiBody.querySelectorAll('.ver-card').length,
    total: page.items(data).length,
    filtered: isFiltered(state.filter),
    groups: [...dom.wikiBody.querySelectorAll('.ver-group')].map((g) => g.dataset.android),
  });
}

// Draws a page. Does not change the URL: callers do that.
async function loadPage(id) {
  const page = pageById(id);
  state.currentId = page.id;

  view.renderNav(dom, state.pages, state.currentId, hashFor);
  view.updateResults(dom, null);
  // Show the loading bar while the page data is fetched.

  try {
    const { text } = await fetchPageData(page);
    state.dataById[page.id] = text;
    if (state.currentId === page.id) renderCurrentPage();
  } catch (err) {
    console.warn(`Could not load ${page.url}: ${err.message}`);
    if (state.currentId === page.id) view.showError(dom, page.id);
  }
}

// Writes the page and filter to the URL. "push" adds a Back entry; "replace" updates the current one.
function writeUrl(id, mode) {
  const hash = buildHash(id, state.filter);
  if (location.hash === hash) return;
  try {
    if (mode === 'push') history.pushState(null, '', hash);
    else history.replaceState(null, '', hash);
  } catch {
    // Some embedded browsers block the History API. The page still works; only the URL is not updated.
  }
}

// Used by search: update the URL first, so Back returns here, then load the page.
async function showPage(id, mode) {
  writeUrl(id, mode);
  await loadPage(id);
}

// Called on Back/Forward, tab clicks, and manual hash edits. Shows the page and filter in the URL.
function onUrlChange() {
  const { id, filter } = parseHash(location.hash, PAGE_IDS);
  const targetId = id || state.pages[0].id;
  const sameFilter = filter.android === state.filter.android && filter.region === state.filter.region;
  // Same page and filter already on screen: nothing to redraw.
  if (targetId === state.currentId && sameFilter) return;

  state.filter = filter;
  if (targetId === state.currentId) renderCurrentPage();
  else loadPage(targetId);
}

// Version data for search: all three files, read once at start-up.
async function loadIndex() {
  const [boot, firmware, ota] = await Promise.all([
    fetch('./data/boot-recovery.json', { cache: 'no-cache' }).then((r) => r.json()),
    fetch('./data/firmware.json', { cache: 'no-cache' }).then((r) => r.json()),
    fetch('./data/ota-packages.json', { cache: 'no-cache' }).then((r) => r.json()),
  ]);
  state.index = buildIndex({ boot, firmware, ota });
}

function runSearch(raw) {
  state.results = searchVersions(state.index, raw);
  // Select the first result, so Enter always has a target.
  state.active = state.results.length ? 0 : -1;
  view.showSearch(dom, raw, state.results, state.active);
}

function clearSearch() {
  dom.searchInput.value = '';
  state.results = [];
  state.active = -1;
  view.showSearch(dom, '', [], -1);
}

// Opens a search result: applies its filter, loads its page, then highlights its card.
async function openResult(i) {
  const item = state.results[i];
  if (!item) return;
  state.filter = { android: item.android, region: item.region };
  clearSearch();
  await showPage(item.page, 'push');
  view.flashVersion(dom, item.version);
}

function bindEvents() {
  // "Try again" in the error box. The box is redrawn on each render, so listen on the parent.
  dom.wikiBody.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-retry]');
    if (btn) loadPage(btn.dataset.retry);
  });

  // Tabs are real links (#page), so history, middle-click and copy-link work without custom routing.
  // Page changes arrive through hashchange (see onUrlChange).
  window.addEventListener('hashchange', onUrlChange);
  window.addEventListener('popstate', onUrlChange);

  // Filters: Android ("All" clears it) and region (click the active one to clear it).
  // Each filter change adds a Back entry and updates the URL.
  dom.androidSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-android]');
    if (!b) return;
    const v = b.dataset.android;
    state.filter.android = state.filter.android === v ? 'all' : v;
    renderCurrentPage();
    writeUrl(state.currentId, 'push');
  });
  dom.regionSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-region]');
    if (!b) return;
    const v = b.dataset.region;
    state.filter.region = state.filter.region === v ? 'all' : v;
    renderCurrentPage();
    writeUrl(state.currentId, 'push');
  });
  dom.clearFilters.addEventListener('click', () => {
    state.filter = { ...NO_FILTER };
    renderCurrentPage();
    writeUrl(state.currentId, 'push');
  });
  dom.helpBtn.addEventListener('click', () => view.toggleFilterHelp(dom));
  document.addEventListener('click', (e) => {
    if (!dom.regionSeg.contains(e.target)) view.hideFilterHelp(dom);
  });

  // Results bar: jump to an Android group, scroll to top, and show Back-to-top after scrolling.
  dom.jumpNav.addEventListener('click', (e) => {
    const b = e.target.closest('[data-jump]');
    if (b) view.scrollToGroup(dom, b.dataset.jump);
  });
  dom.backTop.addEventListener('click', () => view.scrollListToTop(dom));
  // passive: the browser can scroll without waiting for this listener.
  dom.wikiCard.addEventListener('scroll', () => view.updateBackTop(dom), { passive: true });

  // Search panel: arrows move the active result, Enter opens it, Escape closes it.
  // Typing only updates the search, not the URL, so Back does not step through each letter.
  // Debounce: search only after the user pauses typing.
  let debounceTimer;
  dom.searchInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => runSearch(e.target.value), SEARCH_DEBOUNCE_MS);
  });
  dom.searchInput.addEventListener('focus', () => {
    if (dom.searchInput.value.trim()) runSearch(dom.searchInput.value);
  });
  dom.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      clearSearch();
      view.closeSearchPanel(dom);
      return;
    }
    if (!state.results.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      state.active = (state.active + step + state.results.length) % state.results.length;
      view.showSearch(dom, dom.searchInput.value, state.results, state.active);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      openResult(Math.max(0, state.active));
    }
  });
  dom.searchClear.addEventListener('click', clearSearch);
  dom.searchList.addEventListener('click', (e) => {
    const li = e.target.closest('[data-index]');
    if (li) openResult(Number(li.dataset.index));
  });
  document.addEventListener('click', (e) => {
    if (!dom.searchWrap.contains(e.target)) view.closeSearchPanel(dom);
  });

  document.addEventListener('keydown', (e) => {
  // "/" and Ctrl/Cmd+K focus the search box, unless it already has focus.
    const isSlash = e.key === '/' && document.activeElement !== dom.searchInput;
    const isCmdK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
    if (isSlash || isCmdK) {
      e.preventDefault();
      dom.searchInput.focus();
    }
  });
}

async function init() {
  bindEvents();

  // If the search index fails to load, the page list still works.
  await loadIndex().catch((err) => console.warn('Version search unavailable:', err.message));

  // The URL picks the first page and filter. "replace" keeps Back from leaving the site.
  const { id, filter } = parseHash(location.hash, PAGE_IDS);
  state.filter = filter;
  const startId = id || state.pages[0].id;
  await loadPage(startId);
  writeUrl(startId, 'replace');
}

init();
