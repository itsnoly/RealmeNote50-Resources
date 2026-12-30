// URL state: the open page and the active filter, kept in the hash. No DOM.
// Example: #firmware?android=14&region=GDPR. A filter set to 'all' is left out of the URL.

const ANDROID_VALUES = ['15', '14', '13'];
const REGION_VALUES = ['Export', 'GDPR'];

// Reads the hash. Unknown pages or filter values are ignored; id is null for an unknown page.
export function parseHash(hash, pageIds) {
  const raw = String(hash || '').replace(/^#/, '');
  const [pageId = '', query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  const android = params.get('android');
  const region = params.get('region');
  return {
    id: pageIds.includes(pageId) ? pageId : null,
    filter: {
      android: ANDROID_VALUES.includes(android) ? android : 'all',
      region: REGION_VALUES.includes(region) ? region : 'all',
    },
  };
}

// Builds the hash for a page and filter. Filters set to 'all' are not written.
export function buildHash(id, filter) {
  const params = new URLSearchParams();
  if (filter.android !== 'all') params.set('android', filter.android);
  if (filter.region !== 'all') params.set('region', filter.region);
  const query = params.toString();
  return `#${id}${query ? `?${query}` : ''}`;
}
