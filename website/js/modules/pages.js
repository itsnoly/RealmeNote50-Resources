// Fetches a page's JSON data file. Throws on HTTP errors.

export async function fetchPageData(page) {
  // 'no-cache' revalidates with the server on every request. It does not turn caching off.
  const res = await fetch(page.url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`HTTP ${res.status} at ${page.url}`);
  return { text: await res.text() };
}
