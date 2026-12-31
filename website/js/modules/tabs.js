// Tab switching rules. Pure: no DOM and no network, so the rules can be tested on their own.

// What a tab switch does. A page already in memory is drawn at once; only a page not loaded yet is fetched.
export function planSwitch(dataById, id) {
  const inMemory = dataById[id] !== undefined;
  return { fetch: !inMemory, resetScroll: true };
}

// Order of background loading: the open page first, then the others in menu order.
export function preloadOrder(pages, currentId) {
  const ids = pages.map((p) => p.id);
  return [currentId, ...ids.filter((id) => id !== currentId)];
}
