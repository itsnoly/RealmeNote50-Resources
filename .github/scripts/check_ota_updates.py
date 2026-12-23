#!/usr/bin/env python3
"""Decide whether the mirror must run, based on the OTA page of the source wiki.

The mirror runs when the OTA page lists a download URL that the last run did not
see (a new OTA package). Image badges and other links are ignored.

Usage: python check_ota_updates.py <wiki-dir> <last-state.json> <wiki-url> [--force]

Prints one JSON object on stdout:
  {"changed": bool, "reason": str, "urls": [...], "new_urls": [...]}
"""
from __future__ import annotations

import json
import pathlib
import re
import sys

OTA_PAGE = "OTA-Packages.md"
URL_RE = re.compile(r"""https?://[^\s"'<>)]+""")


def is_package_url(url: str) -> bool:
    lowered = url.lower().split("?", 1)[0]
    if "drive.google.com" in lowered or "docs.google.com" in lowered:
        return False  # Google Drive links are ignored completely
    return "allawnofs.com" in lowered or lowered.endswith(".zip")


def load_state(path: pathlib.Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8") or "{}")
    except (OSError, json.JSONDecodeError):
        return {}


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    force = "--force" in sys.argv
    wiki_dir, state_path, wiki_url = args[0], pathlib.Path(args[1]), args[2]

    page = pathlib.Path(wiki_dir, OTA_PAGE)
    if not page.exists():
        print(f"{OTA_PAGE} not found in the source wiki", file=sys.stderr)
        return 1
    urls = sorted({u for u in URL_RE.findall(page.read_text(encoding="utf-8")) if is_package_url(u)})

    state = load_state(state_path)
    previous = set(state.get("ota_urls", []))
    new_urls = sorted(set(urls) - previous)

    if force:
        changed, reason = True, "forced"
    elif not state or "ota_urls" not in state:
        changed, reason = True, "first run"
    elif state.get("wiki_url") != wiki_url:
        changed, reason = True, "source URL changed"
    elif new_urls:
        changed, reason = True, f"{len(new_urls)} new OTA URL(s)"
    else:
        changed, reason = False, "no new OTA URL, mirror skipped"

    print(json.dumps({"changed": changed, "reason": reason, "urls": urls, "new_urls": new_urls}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
