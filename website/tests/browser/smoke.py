"""
Browser smoke tests for the wiki (what the unit tests cannot see: routing, the URL,
filters, search, error handling, the results bar and the layout).

Run (the site must be served first, e.g. `python3 -m http.server 8765` in the project folder):

    pip install playwright && python3 -m playwright install chromium
    python3 tests/browser/smoke.py                      # default: http://localhost:8765/
    BASE=http://localhost:8080/ python3 tests/browser/smoke.py
    BROWSER=webkit python3 tests/browser/smoke.py       # or firefox (after: playwright install webkit)

Exit code is 1 when any check fails.
"""
import json
import os
import pathlib
import sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:8765/")
BROWSER = os.environ.get("BROWSER", "chromium")
results = []


def check(name, ok, detail=""):
    results.append(bool(ok))
    print(("PASS " if ok else "FAIL ") + name + (f"  [{detail}]" if detail else ""))


def scroll_top(pg):
    return pg.evaluate("document.getElementById('wikiCard').scrollTop")


def group_top(pg, android):
    # Where the Android group starts inside the scrolling list (not the page).
    return pg.evaluate("""a => {
        const card = document.getElementById('wikiCard');
        const sec = document.querySelector(`.ver-group[data-android="${a}"]`);
        return sec.getBoundingClientRect().top - card.getBoundingClientRect().top + card.scrollTop;
    }""", android)


# The total comes from the data file, so adding versions does not break this check.
BOOT_DATA = pathlib.Path(__file__).resolve().parents[2] / "data" / "boot-images.json"
TOTAL_VERSIONS = len(json.loads(BOOT_DATA.read_text(encoding="utf-8"))["versions"])
# A jump lands on the group, under the sticky header (about 52 px at most).
TOP_TOLERANCE = 80


def navigation(b):
    print("-- navigation and URL")
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(BASE, wait_until="networkidle"); pg.wait_for_selector(".ver-card")
    check("start: URL gets the first page", pg.url.endswith("#boot-images"), pg.url)

    pg.click("a.nav-item:has-text('Firmware')"); pg.wait_for_selector("h2:has-text('Android')")
    check("tabs are links", pg.get_attribute("a.nav-item:has-text('Firmware')", "href") == "#firmware")
    check("Firmware tab opens", pg.url.endswith("#firmware"), pg.url)
    pg.go_back(); pg.wait_for_timeout(400)
    check("Back returns to the previous page (still on the site)", pg.url.endswith("#boot-images") and "localhost" in pg.url, pg.url)
    pg.go_forward(); pg.wait_for_timeout(400)
    check("Forward returns to Firmware", pg.url.endswith("#firmware"), pg.url)

    pg.click("#androidSeg button[data-android='14']"); pg.click("#regionSeg button[data-region='GDPR']")
    check("filters are written to the URL", "android=14" in pg.url and "region=GDPR" in pg.url, pg.url)
    shown = pg.eval_on_selector_all(".ver-card", "els => els.map(e => e.dataset.region)")
    check("filtered cards are only GDPR", shown and all(r == "GDPR" for r in shown), f"{len(shown)} cards")
    pg.reload(wait_until="networkidle"); pg.wait_for_selector(".ver-card")
    check("reload keeps the filter", pg.get_attribute("#regionSeg button[data-region='GDPR']", "aria-pressed") == "true")
    pg.go_back(); pg.wait_for_timeout(400)
    check("Back removes the last filter step", "region=" not in pg.url and "android=14" in pg.url, pg.url)
    check("no JavaScript errors", not errors, "; ".join(errors))
    pg.close()


def search(b):
    print("-- search")
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    pg.goto(BASE + "#boot-images", wait_until="networkidle"); pg.wait_for_selector(".ver-card")
    before = pg.evaluate("history.length")
    pg.click("#searchInput"); pg.keyboard.type("H.10", delay=40); pg.wait_for_timeout(350)
    check("typing does not add history entries", before == pg.evaluate("history.length"))
    check("search input is a combobox", pg.get_attribute("#searchInput", "role") == "combobox")
    check("search reports the expanded list", pg.get_attribute("#searchInput", "aria-expanded") == "true")
    check("active option is announced", pg.get_attribute("#searchInput", "aria-activedescendant") == "search-option-0")
    pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(50)
    check("arrow keys move the active option", pg.get_attribute("#searchInput", "aria-activedescendant") == "search-option-1")
    pg.keyboard.press("Enter"); pg.wait_for_timeout(900)
    check("Enter opens the result with its filter", "?" in pg.url, pg.url)
    pg.go_back(); pg.wait_for_timeout(400)
    check("Back after a search result returns", "?" not in pg.url, pg.url)
    pg.close()


def search_reveals_card(b):
    print("-- search reveals the card inside the list")
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    pg.goto(BASE + "#firmware", wait_until="networkidle"); pg.wait_for_selector(".ver-card")
    pg.click("#searchInput"); pg.keyboard.type("C.13", delay=40); pg.wait_for_timeout(350)
    pg.keyboard.press("Enter"); pg.wait_for_timeout(1200)
    r = pg.evaluate("""() => { const c=document.getElementById('wikiCard').getBoundingClientRect();
      const v=document.querySelector('[data-version="C.13"]'); if(!v) return null;
      const r=v.getBoundingClientRect(); return r.top>=c.top && r.bottom<=c.bottom+1 && window.scrollY===0; }""")
    check("the version is visible inside the list, and the page does not scroll", r is True)
    pg.close()


def error_and_retry(b):
    print("-- error message and retry")
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    fail = {"on": True}
    pg.route("**/data/firmware.json", lambda route: route.abort() if fail["on"] else route.continue_())
    pg.goto(BASE + "#firmware", wait_until="networkidle"); pg.wait_for_selector(".error-box")
    text = pg.inner_text(".error-box")
    check("error text is friendly and in English", "could not be loaded" in text and "PAGES" not in text and "data/" not in text, text.replace("\n", " | "))
    fail["on"] = False
    pg.click(".retry-btn"); pg.wait_for_selector(".ver-card", timeout=5000)
    check("Try again loads the page", pg.url.endswith("#firmware"))
    pg.close()


def results_bar(b):
    print("-- results bar: count, clear, jump, back to top")
    pg = b.new_page(viewport={"width": 1280, "height": 800})
    pg.goto(BASE + "#boot-images", wait_until="networkidle"); pg.wait_for_selector(".ver-card")
    check("count shows the total", pg.inner_text("#resultsCount") == f"{TOTAL_VERSIONS} versions", pg.inner_text("#resultsCount"))
    check("jump links list the Android versions", pg.eval_on_selector_all(".jump-btn", "els => els.map(e => e.textContent)") == ["15", "14", "13"])
    check("Clear filters is hidden without a filter", not pg.is_visible("#clearFilters"))
    pg.click("#regionSeg button[data-region='GDPR']"); pg.wait_for_timeout(150)
    check("count shows the filtered total", f"of {TOTAL_VERSIONS} versions" in pg.inner_text("#resultsCount"), pg.inner_text("#resultsCount"))
    pg.click("#clearFilters"); pg.wait_for_timeout(150)
    check("Clear filters resets the filter and the URL", pg.inner_text("#resultsCount") == f"{TOTAL_VERSIONS} versions" and "region" not in pg.url, pg.url)
    pg.evaluate("document.getElementById('wikiCard').scrollTop = 1500"); pg.wait_for_timeout(200)
    check("Back to top appears after scrolling", pg.is_visible("#backTop"))
    pg.click("[data-jump='14']"); pg.wait_for_timeout(900)
    gap = abs(scroll_top(pg) - group_top(pg, "14"))
    check("jump to Android 14 lands on its group", gap < TOP_TOLERANCE, f"scroll {int(scroll_top(pg))}, gap {int(gap)}px")
    pg.click("#backTop")
    # Smooth scroll: wait until it arrives (a longer list takes longer), up to 4 s.
    try:
        pg.wait_for_function("document.getElementById('wikiCard').scrollTop < 5", timeout=4000)
    except Exception:
        pass
    check("Back to top returns to the start of the list", scroll_top(pg) < 5, str(int(scroll_top(pg))))
    check("the page itself never scrolls", pg.evaluate("document.documentElement.scrollHeight <= window.innerHeight"))
    pg.close()


def layout(b):
    print("-- layout")
    for name, (w, h) in {"pc": (1280, 800), "phone": (390, 844)}.items():
        pg = b.new_page(viewport={"width": w, "height": h})
        pg.goto(BASE + "#firmware", wait_until="networkidle"); pg.wait_for_selector(".ver-card")
        check(f"{name}: the list scrolls, the page does not",
              pg.evaluate("document.getElementById('wikiCard').scrollHeight > document.getElementById('wikiCard').clientHeight")
              and pg.evaluate("document.documentElement.scrollHeight <= window.innerHeight"))
        check(f"{name}: no sideways scroll on the page",
              pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth"))
        pg.close()


def main():
    failed = 0
    with sync_playwright() as p:
        browser = getattr(p, BROWSER).launch(**({"args": ["--no-sandbox"]} if BROWSER == "chromium" else {}))
        for step in (navigation, search, search_reveals_card, error_and_retry, results_bar, layout):
            step(browser)
        browser.close()
    passed = sum(results)
    print(f"\n{passed} of {len(results)} checks passed on {BROWSER} at {BASE}")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
