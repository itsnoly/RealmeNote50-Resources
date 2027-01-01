// Pure text helpers. No DOM, no state.

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// Escapes text before it goes into innerHTML, so data cannot inject markup.
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

const SIZE_UNITS = ['B', 'KiB', 'MiB', 'GiB'];

// Human-readable size in binary units: 67108864 -> "64 MiB", 1536 -> "1.5 KiB". One decimal only when needed.
export function formatBytes(bytes) {
  let n = Number(bytes);
  let unit = 0;
  while (n >= 1024 && unit < SIZE_UNITS.length - 1) {
    n /= 1024;
    unit++;
  }
  const rounded = Math.round(n * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return `${text} ${SIZE_UNITS[unit]}`;
}
