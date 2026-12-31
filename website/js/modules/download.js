// Saves a file without leaving the page or opening a tab.
// The file is requested in a hidden frame: the browser saves it, and the page stays as it is.

export function downloadInBackground(url, doc = globalThis.document, removeAfterMs = 60000) {
  const frame = doc.createElement('iframe');
  frame.hidden = true;
  frame.setAttribute('aria-hidden', 'true');
  frame.src = url;
  doc.body.append(frame);
  // The frame is not needed once the browser has started the download.
  setTimeout(() => frame.remove(), removeAfterMs);
  return frame;
}
