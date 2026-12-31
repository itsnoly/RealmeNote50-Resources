// Tab switching: a page already in memory is not fetched again, and the other pages load in the background.
// Run: node --test tests/tab-switch.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planSwitch, preloadOrder } from '../js/modules/tabs.js';

const PAGES = [{ id: 'boot-images' }, { id: 'firmware' }, { id: 'ota-updates' }];

test('a page already in memory is drawn without a fetch', () => {
  assert.equal(planSwitch({ firmware: '{}' }, 'firmware').fetch, false);
});

test('a page not loaded yet is fetched', () => {
  assert.equal(planSwitch({ firmware: '{}' }, 'ota-updates').fetch, true);
});

test('every switch scrolls the list back to the top', () => {
  assert.equal(planSwitch({}, 'firmware').resetScroll, true);
  assert.equal(planSwitch({ firmware: '{}' }, 'firmware').resetScroll, true);
});

test('background loading starts with the open page, then the others in menu order', () => {
  assert.deepEqual(preloadOrder(PAGES, 'firmware'), ['firmware', 'boot-images', 'ota-updates']);
});

test('no page is listed twice when loading in the background', () => {
  const order = preloadOrder(PAGES, 'ota-updates');
  assert.equal(new Set(order).size, order.length);
  assert.equal(order.length, PAGES.length);
});

test('main.js uses the switch plan and preloads the pages', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /planSwitch\(state\.dataById, page\.id\)/);
  assert.match(main, /preloadPages\(startId\)/);
});
