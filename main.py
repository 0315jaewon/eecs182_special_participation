from playwright.sync_api import sync_playwright
import json, re, time
from urllib.parse import urljoin, urlparse  # <-- ADDED

# Match "Special Participation D" anywhere in the title, case-insensitive
TITLE_REGEX = re.compile(r"^\s*special\s+participation\s+d\b", re.IGNORECASE)


# Timing knobs
NAV_TIMEOUT_MS = 30000
INITIAL_SETTLE_SECS = 0.8
TITLE_POLL_SECS = 0.4
TITLE_MAX_WAIT_SECS = 6.0
POLITE_DELAY_SECS = 0.4

# Scroll knobs
SCROLL_SLEEP_SECS = 0.8
SCROLL_MAX_ROUNDS = 300
SCROLL_STABLE_ROUNDS = 4

def clean(s: str) -> str:
    if not s:
        return ""
    return re.sub(r"\s+", " ", s.replace("\xa0", " ")).strip()

def normalize_title(s: str) -> str:
    # Lowercase + normalize whitespace; keep punctuation for regex word boundaries
    return clean(s).lower()

def _canon_title_for_match(s: str) -> str:
    if not s:
        return ""
    # Normalize non-breaking spaces and remove common zero-width chars
    s = s.replace("\xa0", " ")
    s = re.sub(r"[\u200B-\u200D\uFEFF]", "", s)  # zero-width space/joiners/BOM
    return s.strip()

def title_is_d(title: str) -> bool:
    # Use match() so it's anchored at the beginning (prevents "Extra Credit ..." matches)
    return bool(TITLE_REGEX.match(_canon_title_for_match(title)))

def page_looks_like_offline_error(page) -> bool:
    body = clean(page.locator("body").inner_text()).lower()
    triggers = [
        "check your internet connection",
        "you appear to be offline",
        "something went wrong",
        "try again",
    ]
    return any(t in body for t in triggers)

def extract_discussion_title_once(page) -> str:
    selectors = [
        "[data-testid*='discussion-title']",
        "[data-testid*='thread-title']",
        "header h1",
        "main h1",
        "h1",
        "header h2",
        "main h2",
        "h2",
    ]
    best = ""
    for sel in selectors:
        loc = page.locator(sel)
        if loc.count() > 0:
            for i in range(min(loc.count(), 5)):
                t = clean(loc.nth(i).inner_text())
                if len(t) > len(best):
                    best = t
    return best

def wait_for_discussion_title(page) -> str:
    deadline = time.time() + TITLE_MAX_WAIT_SECS
    while time.time() < deadline:
        title = extract_discussion_title_once(page)
        if title:
            return title
        time.sleep(TITLE_POLL_SECS)
    return ""

# --- ADDED helper: crop extracted text to start at the LAST occurrence of the thread title ---
def crop_to_last_title(text: str, title: str) -> str:
    if not text or not title:
        return text or ""
    lo = text.lower()
    tlo = title.lower().strip()
    idx = lo.rfind(tlo)
    if idx == -1:
        return text
    return text[idx:].strip()

def extract_post_body_text(page, title: str = "") -> str:
    """
    Your original behavior, but with a safe improvement:
    - prefer candidates that contain the thread title (if provided)
    - then crop to the last occurrence of the title to remove left-pane/nav dumps
    """
    candidates = [
        "[data-testid*='post']",
        "[data-testid*='thread']",
        "article",
        "main section",
        "main",
        ".Post",
        ".post",
        ".discussion",
        ".thread",
    ]

    best_any = ""
    best_with_title = ""

    for sel in candidates:
        loc = page.locator(sel)
        for i in range(min(loc.count(), 6)):
            t = clean(loc.nth(i).inner_text())
            if not t:
                continue

            # Track best overall (original behavior)
            if len(t) > len(best_any):
                best_any = t

            # Track best that contains the thread title (helps avoid random big containers)
            if title:
                if title.lower().strip() in t.lower():
                    if len(t) > len(best_with_title):
                        best_with_title = t

    best = best_with_title or best_any

    # Key fix: chop off the giant “COURSES/CATEGORIES/Load more …” prefix
    if title:
        best = crop_to_last_title(best, title)

    return best

def extract_links(page, base_url: str):
    """
    Your original extraction, but:
    - resolve relative URLs
    - drop edstem.org internal navigation links
    - keep external links + attachments (edusercontent)
    """
    links_out = []
    all_links = page.locator("a")

    for i in range(all_links.count()):
        href = (all_links.nth(i).get_attribute("href") or "").strip()
        if not href:
            continue
        if href.startswith("#") or href.lower().startswith("javascript:"):
            continue

        # Resolve relative URLs properly
        abs_url = urljoin(base_url, href)

        try:
            host = (urlparse(abs_url).netloc or "").lower()
        except Exception:
            continue

        # Drop all edstem.org navigation links (your thread URL is already stored separately)
        if host.endswith("edstem.org"):
            continue

        label = clean(all_links.nth(i).inner_text() or "")[:120]

        links_out.append({"label": label, "url": abs_url})

    # Dedup by URL
    seen = set()
    deduped = []
    for x in links_out:
        if x["url"] in seen:
            continue
        seen.add(x["url"])
        deduped.append(x)

    return deduped

def find_thread_list_scroller(page):
    link = page.locator('a[href*="/discussion/"]').first
    link.wait_for(state="visible", timeout=15000)
    link_handle = link.element_handle()

    scroller_handle = page.evaluate_handle(
        """
        (node) => {
          function isScrollable(el) {
            const style = window.getComputedStyle(el);
            return (
              (style.overflowY === 'auto' || style.overflowY === 'scroll' || style.overflowY === 'overlay')
              && el.scrollHeight > el.clientHeight + 5
            );
          }
          let el = node;
          while (el) {
            if (isScrollable(el)) return el;
            el = el.parentElement;
          }
          return null;
        }
        """,
        link_handle
    )

    if page.evaluate("(el) => el === null", scroller_handle):
        raise RuntimeError("Could not find scrollable thread list container")

    return scroller_handle

def scroll_thread_list_until_loaded(page, scroller_handle):
    stable = 0
    prev_count = -1

    for r in range(SCROLL_MAX_ROUNDS):
        page.evaluate("(el) => el.scrollBy(0, el.scrollHeight)", scroller_handle)
        time.sleep(SCROLL_SLEEP_SECS)

        count = page.locator('a[href*="/discussion/"]').count()

        if count == prev_count:
            stable += 1
        else:
            stable = 0
            prev_count = count

        if stable >= SCROLL_STABLE_ROUNDS:
            print(f"Thread list stabilized after {r+1} rounds with ~{count} threads.")
            break

def collect_all_discussion_urls_from_list(page):
    links = page.locator('a[href*="/discussion/"]')
    urls = []
    for i in range(links.count()):
        href = links.nth(i).get_attribute("href")
        if not href:
            continue
        if href.startswith("/"):
            href = "https://edstem.org" + href
        urls.append(href)
    return sorted(set(urls))

with sync_playwright() as p:
    browser = p.chromium.launch(headless=False)
    context = browser.new_context()
    page = context.new_page()

    page.goto("https://edstem.org/")
    print("Log in manually, then navigate to the EECS182 discussion page.")
    input("Press Enter once you're on the discussion list...")

    scroller = find_thread_list_scroller(page)
    scroll_thread_list_until_loaded(page, scroller)

    thread_urls = collect_all_discussion_urls_from_list(page)
    print(f"Collected {len(thread_urls)} discussion URLs")

    results = []
    failed_urls = []
    no_title_urls = []

    for idx, url in enumerate(thread_urls):
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=NAV_TIMEOUT_MS)
            time.sleep(INITIAL_SETTLE_SECS)

            if page_looks_like_offline_error(page):
                failed_urls.append(url)
                continue

            title = wait_for_discussion_title(page)
            time.sleep(POLITE_DELAY_SECS)

            if not title:
                no_title_urls.append(url)
                continue

            if title_is_d(title):
                print("✓ MATCH:", url)
                print("  TITLE:", title)

                raw_text = extract_post_body_text(page, title=title)
                links = extract_links(page, base_url=url)

                # Optional quick sanity prints (comment out if noisy)
                print("  TEXT PREVIEW:", raw_text[:160])
                print("  LINKS KEPT:", len(links))

                results.append({
                    "url": url,
                    "title": title,
                    "raw_text": raw_text,
                    "links": links
                })

            if idx % 20 == 0:
                print(f"Processed {idx}/{len(thread_urls)} — kept {len(results)}")

        except Exception as e:
            print("! error visiting:", url, e)
            failed_urls.append(url)

    with open("special_participation_d_raw.json", "w") as f:
        json.dump(results, f, indent=2)

    with open("special_participation_d_urls.txt", "w") as f:
        for r in results:
            f.write(f"{r['url']} | {r['title']}\n")

    print(f"\nDone. Found {len(results)} Special Participation D posts.")
    if failed_urls:
        print(f"Failed URLs: {len(failed_urls)}")
    if no_title_urls:
        print(f"No-title URLs: {len(no_title_urls)}")

    browser.close()
