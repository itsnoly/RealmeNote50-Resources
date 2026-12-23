#!/usr/bin/env python3
"""Stream boot.img and vendor_boot.img out of ONE OTA package per run.

Output layout, same as the original repository:
  boot-recovery/Android-N/<Export|GDPR>/<build>/boot.zip        (contains boot.img)
  boot-recovery/Android-N/<Export|GDPR>/<build>/vendor_boot.zip (contains vendor_boot.img)

Input: --android (13, 14 or 15), --region (Export or GDPR), --build (e.g. H.10), --url (the package).

For each package the zip directory and the payload manifest are read with Range requests, and only
the data of boot and vendor_boot is downloaded. Each image is checked against the manifest SHA-256.
A file that already exists (on disk or tracked by git) is never replaced. ota-images.json keeps one
record per build.
"""
from __future__ import annotations

import argparse
import bz2
import hashlib
import json
import lzma
import re
import struct
import subprocess
import tempfile
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import requests

UA = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36"
MAX_BYTES = 100 * 1000 * 1000  # GitHub rejects any file above 100 MB
IMAGES = {"boot": "boot.zip", "vendor_boot": "vendor_boot.zip"}
ANDROID_VERSIONS = ("13", "14", "15")
REGIONS = ("Export", "GDPR")
BUILD_RE = re.compile(r"^[A-Za-z]\.\d{2}( \(incl\. EEA\))?$")
OP_TYPES = {0: "REPLACE", 1: "REPLACE_BZ", 8: "REPLACE_XZ"}


def log(msg: str) -> None:
    print(msg, flush=True)


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ---------- HTTP range helpers ----------

def rng(url: str, start: int, length: int) -> bytes:
    r = requests.get(url, headers={"User-Agent": UA, "Range": f"bytes={start}-{start + length - 1}"},
                     timeout=120, stream=True)
    try:
        if r.status_code != 206:
            raise RuntimeError(f"range request answered HTTP {r.status_code}")
        data = b""
        for chunk in r.iter_content(1 << 16):
            data += chunk
            if len(data) >= length:
                break
        return data[:length]
    finally:
        r.close()


def total_size(url: str) -> int:
    r = requests.get(url, headers={"User-Agent": UA, "Range": "bytes=0-0"}, timeout=60, stream=True)
    try:
        if r.status_code != 206:
            raise RuntimeError(f"HTTP {r.status_code}")
        return int(r.headers["Content-Range"].split("/")[-1])
    finally:
        r.close()


def find_central_directory(url: str, size: int) -> tuple[int, int]:
    tail_start = max(0, size - 65536)
    tail = rng(url, tail_start, size - tail_start)
    eocd = tail.rfind(b"PK\x05\x06")
    if eocd < 0:
        raise RuntimeError("no end-of-central-directory record")
    cd_size, cd_offset = struct.unpack_from("<II", tail, eocd + 12)
    if cd_offset == 0xFFFFFFFF or cd_size == 0xFFFFFFFF:
        loc = tail.rfind(b"PK\x06\x07")
        if loc < 0:
            raise RuntimeError("zip64 locator missing")
        z64 = rng(url, struct.unpack_from("<Q", tail, loc + 8)[0], 56)
        if z64[:4] != b"PK\x06\x06":
            raise RuntimeError("zip64 record missing")
        cd_size, cd_offset = struct.unpack_from("<QQ", z64, 40)
    return cd_offset, cd_size


def find_entry(url: str, cd_offset: int, cd_size: int, wanted: str) -> dict | None:
    cd = rng(url, cd_offset, cd_size)
    pos = 0
    while pos + 46 <= len(cd) and cd[pos:pos + 4] == b"PK\x01\x02":
        method = struct.unpack_from("<H", cd, pos + 10)[0]
        comp, uncomp = struct.unpack_from("<II", cd, pos + 20)
        name_len, extra_len, comment_len = struct.unpack_from("<HHH", cd, pos + 28)
        local_off = struct.unpack_from("<I", cd, pos + 42)[0]
        name = cd[pos + 46:pos + 46 + name_len].decode("utf-8", "replace")
        extra = cd[pos + 46 + name_len:pos + 46 + name_len + extra_len]
        if name == wanted:
            if 0xFFFFFFFF in (uncomp, comp, local_off):
                i = 0
                while i + 4 <= len(extra):
                    hid, hlen = struct.unpack_from("<HH", extra, i)
                    if hid == 0x0001:
                        vals = list(struct.unpack_from("<" + "Q" * (hlen // 8), extra, i + 4))
                        k = 0
                        if uncomp == 0xFFFFFFFF:
                            uncomp = vals[k]; k += 1
                        if comp == 0xFFFFFFFF:
                            comp = vals[k]; k += 1
                        if local_off == 0xFFFFFFFF:
                            local_off = vals[k]; k += 1
                    i += 4 + hlen
            return {"method": method, "comp_size": comp, "uncomp_size": uncomp, "local_offset": local_off}
        pos += 46 + name_len + extra_len + comment_len
    return None


# ---------- payload.bin ----------

def varint(buf: bytes, i: int) -> tuple[int, int]:
    shift, val = 0, 0
    while True:
        b = buf[i]
        i += 1
        val |= (b & 0x7F) << shift
        if not b & 0x80:
            return val, i
        shift += 7


def fields(buf: bytes):
    """Yield (field number, wire type, value) of a protobuf message."""
    i = 0
    while i < len(buf):
        key, i = varint(buf, i)
        num, wt = key >> 3, key & 7
        if wt == 0:
            val, i = varint(buf, i)
        elif wt == 2:
            ln, i = varint(buf, i)
            val = buf[i:i + ln]
            i += ln
        elif wt == 1:
            val = buf[i:i + 8]; i += 8
        elif wt == 5:
            val = buf[i:i + 4]; i += 4
        else:
            raise RuntimeError(f"unsupported protobuf wire type {wt}")
        yield num, wt, val


def read_manifest(url: str, payload_start: int) -> tuple[bytes, int]:
    head = rng(url, payload_start, 24)
    if head[:4] != b"CrAU":
        raise RuntimeError("payload.bin has no CrAU magic")
    version, manifest_size = struct.unpack_from(">QQ", head, 4)
    sig_size = struct.unpack_from(">I", rng(url, payload_start + 20, 4))[0] if version >= 2 else 0
    header_size = 24 if version >= 2 else 20
    manifest = rng(url, payload_start + header_size, manifest_size)
    data_base = payload_start + header_size + manifest_size + sig_size
    return manifest, data_base


def parse(manifest: bytes) -> tuple[int, dict]:
    block_size, parts = 4096, {}
    for num, wt, val in fields(manifest):
        if num == 3 and wt == 0:
            block_size = val
        if num == 13 and wt == 2:
            part = {"name": None, "size": None, "hash": None, "ops": []}
            for n2, w2, v2 in fields(val):
                if n2 == 1:
                    part["name"] = v2.decode("utf-8", "replace")
                elif n2 == 7 and w2 == 2:
                    for n3, _, v3 in fields(v2):
                        if n3 == 1:
                            part["size"] = v3
                        elif n3 == 2:
                            part["hash"] = v3
                elif n2 == 8:
                    op = {"type": 0, "data_offset": 0, "data_length": 0, "extents": []}
                    for n3, w3, v3 in fields(v2):
                        if n3 == 1:
                            op["type"] = v3
                        elif n3 == 2:
                            op["data_offset"] = v3
                        elif n3 == 3:
                            op["data_length"] = v3
                        elif n3 == 6 and w3 == 2:
                            ext = {"start": 0, "num": 0}
                            for n4, _, v4 in fields(v3):
                                if n4 == 1:
                                    ext["start"] = v4
                                elif n4 == 2:
                                    ext["num"] = v4
                            op["extents"].append(ext)
                    part["ops"].append(op)
            parts[part["name"]] = part
    return block_size, parts


def build_image(url: str, data_base: int, block_size: int, part: dict) -> bytes:
    size = part["size"]
    out = bytearray(size)
    for op in part["ops"]:
        raw = rng(url, data_base + op["data_offset"], op["data_length"]) if op["data_length"] else b""
        t = op["type"]
        if t == 0:
            data = raw
        elif t == 8:
            data = lzma.decompress(raw)
        elif t == 1:
            data = bz2.decompress(raw)
        else:
            raise RuntimeError(f"operation {OP_TYPES.get(t, t)} not supported")
        pos = 0
        for ext in op["extents"]:
            n = ext["num"] * block_size
            off = ext["start"] * block_size
            chunk = data[pos:pos + n]
            end = min(off + len(chunk), size)
            if end > off:
                out[off:end] = chunk[: end - off]
            pos += n
    return bytes(out)


# ---------- one build (one URL typed by hand) ----------

def entry_dir(android, region: str, build: str) -> str:
    return f"boot-recovery/Android-{android}/{region}/{build}"


def validate_entry(android, region: str, build: str, url: str) -> dict:
    """Check one typed entry and return it with its build folder. Raises ValueError."""
    android = str(android).strip()
    if android not in ANDROID_VERSIONS:
        raise ValueError(f"Android version must be one of {ANDROID_VERSIONS}, got {android!r}")
    if region not in REGIONS:
        raise ValueError(f"region must be one of {REGIONS}, got {region!r}")
    build = build.strip()
    if not BUILD_RE.match(build):
        raise ValueError(f"build must look like H.10 (optionally '(incl. EEA)'), got {build!r}")
    url = url.strip()
    if not url.startswith("https://"):
        raise ValueError("URL must start with https://")
    if "drive.google.com" in url or "docs.google.com" in url:
        raise ValueError("Google Drive links are ignored completely")
    return {"android": android, "region": region, "build": build, "url": url,
            "dir": entry_dir(android, region, build)}


def process_entry(entry: dict, root: Path, tracked: frozenset | set = frozenset()) -> dict:
    """Stream one OTA package and write the boot.zip and vendor_boot.zip that do not exist yet.

    A file counts as existing when git tracks it or it is on disk; existing files are never replaced.
    """
    folder = entry["dir"]
    out = {"dir": folder, "url": entry["url"], "updated_at": now_utc(), "files": {}}
    pending = {}
    for image, name in IMAGES.items():
        rel = f"{folder}/{name}"
        if rel in tracked or (root / rel).exists():
            out["files"][name] = {"path": rel, "status": "exists"}
        else:
            pending[image] = name
    if not pending:
        out["status"] = "exists"
        return out
    try:
        total_size(entry["url"])  # refuse links that do not answer range requests
    except Exception as e:  # noqa: BLE001
        out.update(status="unreachable", error=f"{type(e).__name__}: {e}")
        return out
    try:
        with tempfile.TemporaryDirectory() as tmp:
            images = extract_images(entry["url"], Path(tmp))
            for image, name in pending.items():
                rel = f"{folder}/{name}"
                zip_bytes = write_zip(images[image], root / rel, image)
                record = {"path": rel, "sha256": images[image]["sha256"],
                          "bytes": images[image]["bytes"], "zip_bytes": zip_bytes}
                if zip_bytes > MAX_BYTES:
                    (root / rel).unlink()
                    record["status"] = "too_large_for_git"
                else:
                    record["status"] = "written"
                out["files"][name] = record
    except Exception as e:  # noqa: BLE001
        out.update(status="error", error=f"{type(e).__name__}: {e}")
        return out
    statuses = {f["status"] for f in out["files"].values()}
    if "too_large_for_git" in statuses:
        out["status"] = "too_large_for_git"
    elif "written" in statuses:
        out["status"] = "built"
    else:
        out["status"] = "exists"
    return out


def paths_to_commit(records: list[dict], root: Path) -> list[str]:
    """Files written in this run that are on disk. Nothing else may be staged."""
    paths = []
    for rec in records:
        for f in rec.get("files", {}).values():
            if f.get("status") == "written" and (root / f["path"]).exists():
                paths.append(f["path"])
    return paths


def record_result(index: dict, result: dict) -> None:
    """Store a result in the index. An 'exists' result never overwrites a record already there."""
    if result["status"] == "exists" and result["dir"] in index:
        return
    index[result["dir"]] = result


def tracked_files(root: Path) -> set[str]:
    try:
        out = subprocess.run(["git", "-C", str(root), "ls-files", "-z"], capture_output=True, check=True).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return set()
    return {p for p in out.decode("utf-8").split("\0") if p}


def extract_images(url: str, tmp: Path) -> dict:
    """Read only the boot and vendor_boot data of one package, check each image against the manifest."""
    size = total_size(url)
    cd_offset, cd_size = find_central_directory(url, size)
    entry = find_entry(url, cd_offset, cd_size, "payload.bin")
    if not entry:
        raise RuntimeError("payload.bin not in the zip directory")
    if entry["method"] != 0:
        raise RuntimeError("payload.bin is compressed inside the zip; range reads are not possible")
    lh = rng(url, entry["local_offset"], 30)
    name_len, extra_len = struct.unpack_from("<HH", lh, 26)
    payload_start = entry["local_offset"] + 30 + name_len + extra_len
    manifest, data_base = read_manifest(url, payload_start)
    block_size, parts = parse(manifest)
    images = {}
    for name in ("boot", "vendor_boot"):
        part = parts.get(name)
        if part is None:
            raise RuntimeError(f"partition {name} not in the manifest")
        image = build_image(url, data_base, block_size, part)
        if hashlib.sha256(image).digest() != part["hash"]:
            raise RuntimeError(f"{name}.img SHA-256 does not match the manifest")
        path = tmp / f"{name}.img"
        path.write_bytes(image)
        images[name] = {"file": path, "sha256": hashlib.sha256(image).hexdigest(), "bytes": len(image)}
    return images


def write_zip(image: dict, dest: Path, name: str) -> int:
    """Write one zip holding one image, named after its partition (boot.img / vendor_boot.img)."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.write(image["file"], f"{name}.img")
    return dest.stat().st_size


def load_index(path: Path) -> dict:
    if not path.exists():
        return {}
    return {e["dir"]: e for e in json.loads(path.read_text(encoding="utf-8"))}


def save_index(path: Path, index: dict) -> None:
    path.write_text(json.dumps([index[k] for k in sorted(index)], indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo-root", default=".")
    ap.add_argument("--android", default="", help="Android version: 13, 14 or 15")
    ap.add_argument("--region", default="", help="Export or GDPR")
    ap.add_argument("--build", default="", help="build name, e.g. H.10")
    ap.add_argument("--url", default="", help="download link of the OTA package")
    ap.add_argument("--list-to-commit", action="store_true", help="print the paths to stage, then exit")
    args = ap.parse_args()

    root = Path(args.repo_root).resolve()
    index_path = root / "ota-images.json"
    if args.list_to_commit:
        for path in paths_to_commit(list(load_index(index_path).values()), root):
            print(path)
        return 0

    try:
        entry = validate_entry(args.android, args.region, args.build, args.url)
    except ValueError as e:
        log(f"invalid input: {e}")
        return 2

    index = load_index(index_path)
    result = process_entry(entry, root, frozenset(tracked_files(root)))
    record_result(index, result)
    save_index(index_path, index)
    log(f"[{result['status']}] {result['dir']}" + (f" ({result['error']})" if "error" in result else ""))
    return 0 if result["status"] in ("built", "exists") else 1


if __name__ == "__main__":
    raise SystemExit(main())
