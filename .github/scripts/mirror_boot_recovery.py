#!/usr/bin/env python3
"""Track boot.zip and vendor_boot.zip from the source wiki in manifest.json.

Manifest-only mode: no binary is stored in this repository. For each listed file
the script requests its headers, and when it is new or changed it downloads the
file to a temporary location, validates it as a zip, records its SHA-256 and
deletes the copy. The files stay on the source host.

The source wiki's Boot & Recovery page lists the links. The destination wiki's
Boot & Recovery page gets a generated block (between markers) with the builds,
the links to the source files and the SHA-256 of boot.zip.

Usage: python mirror_boot_recovery.py --repo-root . [--max-new N] [--limit N]
                                      [--wiki-url URL] [--publish-dir DIR]
                                      [--summary-file FILE] [--dry-run]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, unquote

UPSTREAM = "itsnoly/RealmeNote50-Resources"
DEFAULT_WIKI_URL = f"https://github.com/{UPSTREAM}.wiki.git"
PAGE = "Boot-&-Recovery.md"
RAW_BASE = f"https://github.com/{UPSTREAM}/raw/refs/heads/main/boot-recovery/"
LINK_RE = re.compile(r'href="(' + re.escape(RAW_BASE) + r'[^"]+?/(?:vendor_boot|boot)\.zip)"')

USER_AGENT = "boot-recovery-mirror/1.0"
TIMEOUT = 60
TRIES = 4
CHUNK = 1 << 20
MAX_FAILURE_RATIO = 0.2  # above this share of failures, abort without writing anything

MARK_START = "<!-- mirror:start -->"
MARK_END = "<!-- mirror:end -->"


def log(msg: str) -> None:
    print(msg, flush=True)


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def open_url(url: str, method: str = "GET"):
    req = urllib.request.Request(url, method=method, headers={"User-Agent": USER_AGENT})
    return urllib.request.urlopen(req, timeout=TIMEOUT)


def read_wiki_page(wiki_url: str, workdir: Path) -> str:
    subprocess.run(["git", "clone", "--depth", "1", "--quiet", wiki_url, str(workdir)], check=True)
    return (workdir / PAGE).read_text(encoding="utf-8")


def parse_entries(text: str) -> dict[str, str]:
    """Return {path relative to boot-recovery/: URL}, e.g. 'Android-15/Export/H.08/boot.zip'."""
    entries: dict[str, str] = {}
    for m in LINK_RE.finditer(text):
        url = m.group(1)
        rel = unquote(url[len(RAW_BASE):])
        entries.setdefault(rel, url)
    return entries


def probe(url: str) -> dict:
    """HEAD request: size and ETag without downloading. state = ok | gone | error."""
    last = "?"
    for attempt in range(1, TRIES + 1):
        try:
            with open_url(url, "HEAD") as r:
                return {
                    "state": "ok",
                    "size": int(r.headers.get("Content-Length") or -1),
                    "etag": r.headers.get("ETag"),
                }
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                return {"state": "gone", "code": e.code}
            last = f"HTTP {e.code}"
            if e.code not in (408, 425, 429) and e.code < 500:
                return {"state": "error", "code": last}
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last = str(e)
        time.sleep(min(60, 5 * attempt))
    return {"state": "error", "code": last}


def hash_remote(url: str) -> tuple[str, int]:
    """Stream the file to a temporary folder, validate it as a zip, return (SHA-256, size).

    The copy is deleted when the function returns. Nothing is kept in the repository.
    """
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "file.zip"
        digest, size = hashlib.sha256(), 0
        with open(path, "wb") as f, open_url(url) as r:
            if "text/html" in (r.headers.get("Content-Type") or "").lower():
                raise ValueError("server returned HTML instead of a zip")
            while chunk := r.read(CHUNK):
                f.write(chunk)
                digest.update(chunk)
                size += len(chunk)
        with zipfile.ZipFile(path) as z:
            if z.testzip() is not None:
                raise ValueError("corrupted zip")
    return digest.hexdigest(), size


def build_block(manifest: dict) -> str:
    """Markdown table of the tracked builds, linking to the source files.

    No timestamp on purpose: the block changes only when the manifest changes,
    so runs without new entries do not create wiki commits.
    """
    groups: dict[tuple[str, str, str], dict[str, dict]] = {}
    for rel, info in manifest.items():
        if info.get("status") != "ok":
            continue
        parts = rel.split("/")  # Android-15 / Export / H.08 / boot.zip
        if len(parts) != 4:
            continue
        android, region, build, fname = parts
        groups.setdefault((android, region, build), {})[fname] = info

    def link(files: dict, fname: str) -> str:
        if fname not in files:
            return "-"
        return f"[{fname}]({files[fname]['url']})"

    lines = [
        MARK_START,
        "## Tracked builds",
        "",
        "_Generated by the mirror workflow. Edits inside this block are overwritten._",
        "",
        "| Android | Region | Build | boot.zip | vendor_boot.zip | SHA-256 (boot.zip) |",
        "|---|---|---|---|---|---|",
    ]
    for (android, region, build), files in sorted(groups.items()):
        sha = (files.get("boot.zip", {}).get("sha256") or "")[:12]
        lines.append(
            f"| {android.split('-', 1)[-1]} | {region} | {build} | "
            f"{link(files, 'boot.zip')} | {link(files, 'vendor_boot.zip')} | `{sha or '-'}` |"
        )
    lines.append(MARK_END)
    return "\n".join(lines) + "\n"


def publish_block(page: Path, block: str) -> bool:
    """Replace the block between the markers (or append it). Returns True if the page changed."""
    text = page.read_text(encoding="utf-8") if page.exists() else ""
    if MARK_START in text and MARK_END in text:
        pre, rest = text.split(MARK_START, 1)
        _, post = rest.split(MARK_END, 1)
        new = pre + block.rstrip("\n") + post
    else:
        new = (text.rstrip("\n") + "\n\n" if text else "") + block
    if new == text:
        return False
    page.parent.mkdir(parents=True, exist_ok=True)
    page.write_text(new, encoding="utf-8")
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--repo-root", default=".", help="repository holding manifest.json")
    ap.add_argument("--limit", type=int, default=0, help="only process the first N entries of the wiki (testing)")
    ap.add_argument("--max-new", type=int, default=0,
                    help="hash at most N new or changed files per run (0 = no limit)")
    ap.add_argument("--wiki-url", default=DEFAULT_WIKI_URL, help="git URL of the source wiki (read only)")
    ap.add_argument("--publish-dir", default="",
                    help="local clone of the destination wiki; its boot/recovery page gets the block")
    ap.add_argument("--summary-file", default="", help="write a Markdown summary of this run here")
    ap.add_argument("--dry-run", action="store_true", help="show what would happen, write nothing")
    args = ap.parse_args()

    root = Path(args.repo_root).resolve()
    manifest_path = root / "manifest.json"
    manifest: dict = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}

    with tempfile.TemporaryDirectory() as tmp:
        text = read_wiki_page(args.wiki_url, Path(tmp) / "wiki")
    entries = parse_entries(text)
    if not entries:
        log("No boot/vendor_boot links found in the source wiki. Aborting without changes.")
        return 1

    rels = list(entries)[: args.limit] if args.limit else list(entries)
    log(f"{len(rels)} file(s) listed in the source wiki")

    # Phase 1: HEAD requests only
    plan: dict[str, tuple[str, dict]] = {}
    gone: list[str] = []
    errors: list[str] = []
    for rel in rels:
        url = entries[rel]
        p = probe(url)
        if p["state"] == "gone":
            gone.append(rel)
            log(f"  [not found] {rel} (HTTP {p['code']})")
        elif p["state"] == "error":
            errors.append(rel)
            log(f"  [inconclusive] {rel} ({p['code']})")
        else:
            plan[rel] = (url, p)

    failed = len(gone) + len(errors)
    if failed > MAX_FAILURE_RATIO * len(rels):
        log(f"Safety stop: {failed} of {len(rels)} checks failed. Nothing was written.")
        return 2

    # Phase 2: hash only what is new or changed
    now = now_utc()
    unchanged = 0
    hashed = 0
    limit_hit = False
    new_list: list[tuple[str, int]] = []
    changed_list: list[str] = []
    for rel, (url, p) in plan.items():
        info = manifest.get(rel)
        if info and info.get("size") == p["size"] and info.get("etag") == p["etag"]:
            info["status"], info["last_checked"] = "ok", now
            info.pop("upstream_changed", None)
            unchanged += 1
            continue

        if args.max_new and hashed >= args.max_new:
            limit_hit = True
            log(f"  reached the limit of {args.max_new} file(s); the rest waits for the next run")
            break

        kind = "NEW" if info is None else "CHANGED"
        log(f"  [{kind}] {rel}")
        if args.dry_run:
            continue

        try:
            sha, real_size = hash_remote(url)
        except Exception as e:  # noqa: BLE001 - any failure means "not recorded"
            errors.append(rel)
            log(f"    failed: {e}")
            continue

        hashed += 1
        if info is None:
            manifest[rel] = {
                "url": url, "size": real_size, "etag": p["etag"], "sha256": sha,
                "first_seen": now, "last_checked": now, "status": "ok",
            }
            new_list.append((rel, real_size))
        elif info.get("sha256") == sha:
            info.update(url=url, size=real_size, etag=p["etag"], last_checked=now, status="ok")
            info.pop("upstream_changed", None)
            unchanged += 1
        else:
            info.update(
                previous_sha256=info.get("sha256"), sha256=sha, url=url, size=real_size,
                etag=p["etag"], last_checked=now, status="ok", upstream_changed=True,
            )
            changed_list.append(rel)

    # Items removed upstream or from the wiki: mark them, keep their record
    for rel in gone:
        if rel in manifest:
            manifest[rel]["status"], manifest[rel]["last_checked"] = "removed_upstream", now
    if not args.limit:
        for rel, info in manifest.items():
            if rel not in entries and info.get("status") == "ok":
                info["status"], info["last_checked"] = "removed_from_wiki", now

    if args.dry_run:
        log("Dry run: nothing was written.")
        return 0

    manifest_path.write_text(
        json.dumps(dict(sorted(manifest.items())), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    log(f"Recorded: {len(new_list)} new | {len(changed_list)} changed | "
        f"{unchanged} unchanged | {len(gone)} not found | {len(errors)} failed")

    wiki_status = "not published"
    if args.publish_dir:
        page = Path(args.publish_dir).resolve() / PAGE
        changed = publish_block(page, build_block(manifest))
        wiki_status = "updated" if changed else "unchanged"
        log(f"Wiki page {PAGE}: {wiki_status}")

    if args.summary_file:
        lines = [
            "## Mirror run",
            "",
            f"- Source wiki: `{args.wiki_url}`",
            f"- Files listed in the source: {len(rels)}",
            "",
            "| Result | Files |",
            "|---|---|",
            f"| New, recorded | {len(new_list)} |",
            f"| Changed upstream (flagged for review) | {len(changed_list)} |",
            f"| Unchanged | {unchanged} |",
            f"| Not found in source | {len(gone)} |",
            f"| Failed | {len(errors)} |",
        ]
        if limit_hit:
            lines += ["", f"> Limit of {args.max_new} file(s) reached. The rest runs on the next execution."]
        if new_list:
            lines += ["", "### New", ""]
            lines += [f"- `{rel}` ({size:,} bytes)" for rel, size in new_list]
        if changed_list:
            lines += ["", "### Changed upstream (manifest updated, flagged)", ""]
            lines += [f"- `{rel}`" for rel in changed_list]
        if gone:
            lines += ["", "### Not found in source", ""]
            lines += [f"- `{rel}`" for rel in gone]
        Path(args.summary_file).write_text("\n".join(lines) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
