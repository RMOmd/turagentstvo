import json
import re
import sys
from playwright.sync_api import sync_playwright


def parse_google_maps(url: str) -> dict:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            page = browser.new_page(locale="en-US", viewport={"width": 1280, "height": 800})
            page.goto(url, wait_until="domcontentloaded", timeout=20000)
            page.wait_for_timeout(3500)

            data = page.evaluate(
                """() => {
                  const text = (document.body.innerText || '').slice(0, 5000);
                  const ariaStars = Array.from(document.querySelectorAll('[aria-label]'))
                    .map(el => el.getAttribute('aria-label') || '')
                    .filter(s => /\\b[1-5][.,]\\d\\s*star/i.test(s) || /review/i.test(s) || /closed/i.test(s));
                  return {
                    title: document.title || '',
                    aria: ariaStars.slice(0, 15),
                    text: text
                  };
                }"""
            )
        finally:
            browser.close()

    score5 = None
    reviews = 0
    text = data.get("text", "")
    title = data.get("title", "")
    aria_joined = " ".join(data.get("aria", []))
    all_content = f"{title}\n{text}\n{aria_joined}"

    is_permanently_closed = bool(re.search(
        r"\b(permanently closed|закрыто навсегда|închis definitiv)\b",
        all_content,
        re.IGNORECASE
    ))
    is_temporarily_closed = bool(re.search(
        r"\b(temporarily closed|временно закрыто|închis temporar)\b",
        all_content,
        re.IGNORECASE
    ))

    closure_status = None
    if is_permanently_closed:
        closure_status = "permanently_closed"
    elif is_temporarily_closed:
        closure_status = "temporarily_closed"

    for label in data.get("aria", []):
        m = re.search(r"([1-5][.,]\d)\s*stars?", label, re.IGNORECASE)
        if m and score5 is None:
            score5 = float(m.group(1).replace(",", "."))
        rm = re.search(r"([\d,.\s]+)\s*reviews?", label, re.IGNORECASE)
        if rm and reviews == 0:
            digits = re.sub(r"[^\d]", "", rm.group(1))
            if digits:
                reviews = int(digits)

    if score5 is None:
        m = re.search(r"\b([1-5]\.\d)\b\s*(?:\([\d,]+\)|5-star|\d-star)", text)
        if m:
            score5 = float(m.group(1))
    if reviews == 0:
        rm = re.search(r"\b[1-5]\.\d\s*\(([\d,]+)\)", text)
        if rm:
            reviews = int(rm.group(1).replace(",", ""))

    return {
        "score5": score5,
        "reviewsCount": reviews,
        "title": title,
        "isClosed": bool(closure_status),
        "closureStatus": closure_status
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing URL"}))
        sys.exit(1)
    try:
        res = parse_google_maps(sys.argv[1])
        print(json.dumps(res, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        sys.exit(1)

