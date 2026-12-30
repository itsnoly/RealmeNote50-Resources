// Version search across the boot, firmware and OTA data files. No DOM.

// Ignores case, dots and spaces: "H.20", "h20" and "H 20" are the same query.
const normalize = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// Builds one flat list of searchable versions from the three data files.
export function buildIndex({ boot, firmware, ota }) {
  const items = boot.versions.map((v) => ({
    page: 'boot-recovery',
    pageTitle: 'Boot & Recovery',
    version: v.version,
    region: v.region,
    android: v.android,
  }));
  for (const f of firmware.firmware) {
    items.push({ page: 'firmware', pageTitle: 'Firmware', version: f.version, region: f.region, android: f.android });
  }
  for (const p of ota.packages) {
    items.push({ page: 'ota-packages', pageTitle: 'OTA Packages', version: p.version, region: p.region, android: p.android });
  }
  return items;
}

// Ranking, highest first: exact version, starts with query, contains query,
// Android number, region name (prefix). Ties: newest Android first, then version order.
export function searchVersions(items, query, limit = 60) {
  const q = normalize(query);
  if (!q) return [];
  const raw = query.trim();

  const scored = [];
  for (const item of items) {
    const v = normalize(item.version);
    let score = 0;
    if (v === q) score = 100;
    else if (v.startsWith(q)) score = 80;
    else if (v.includes(q)) score = 60;
    // Android is an exact match on the trimmed query: "15" matches Android 15, "1" does not.
    else if (item.android === raw) score = 50;
    else if (normalize(item.region).startsWith(q)) score = 30;
    if (score) scored.push({ item, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      Number(b.item.android) - Number(a.item.android) ||
      a.item.version.localeCompare(b.item.version, undefined, { numeric: true })
  );
  return scored.slice(0, limit).map((s) => s.item);
}
