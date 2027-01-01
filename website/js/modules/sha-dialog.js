// What the SHA-256 dialog shows for one version. No DOM.
// The hashes in boot-images.json are of the .img files inside each zip (boot.img, vendor_boot.img),
// not of the zip the user downloads. The dialog names them that way, so nobody checks the zip by mistake.
import { formatBytes } from './text.js';

const IMAGES = [
  { key: 'boot', name: 'boot.img', zip: 'boot.zip' },
  { key: 'vendor_boot', name: 'vendor_boot.img', zip: 'vendor_boot.zip' },
];

// Expected: { version, region, hashes?: { boot: { sha256, bytes }, vendor_boot: { sha256, bytes } } }
// bytes is the size of the .img. Returns null when the version has no hashes, so the card gets no icon.
export function shaDialogModel(v) {
  if (!v.hashes) return null;
  const files = IMAGES.filter((img) => v.hashes[img.key] && v.hashes[img.key].sha256).map((img) => {
    const h = v.hashes[img.key];
    return { name: img.name, zip: img.zip, sha256: h.sha256, size: h.bytes ? formatBytes(h.bytes) : '' };
  });
  if (!files.length) return null;
  return { title: `${v.version} · ${v.region}`, files };
}
