// Copies text to the clipboard. No DOM. Resolves to true on success, false when the browser has no
// clipboard API or refuses the write (for example, a page inside an embedded frame).
export async function copyText(text, nav = globalThis.navigator) {
  try {
    if (!nav?.clipboard?.writeText) return false;
    await nav.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
