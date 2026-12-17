#!/usr/bin/env python3
"""
Scrape Yuyu-tei sell prices (JPY) per set and append them to a price history.

Usage:
    python3 scrape_prices.py [--sets op16 st21] [--db optcg.db] [--out app/public/prices.json]

One request per set page, spaced out to stay polite. A price point is only
appended when it differs from the last one recorded for that printing.
"""

import argparse
import json
import re
import sqlite3
import sys
import time
import urllib.request
from html import unescape
from datetime import date
from pathlib import Path

ROOT = Path(__file__).parent
DEFAULT_OUT = ROOT / "app" / "public" / "prices.json"
SET_URL = "https://yuyu-tei.jp/sell/opc/s/{}"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
DELAY_SECONDS = 3

ALT_RE = re.compile(r'alt="([A-Z0-9]+-\d+)\s+(\S+)\s+([^"]*)"\s+class="card')
PRICE_RE = re.compile(r'class="d-block text-end[^"]*">\s*([\d,]+)\s*円')
VER_RE = re.compile(r'value="([^"]+)" class="cart_ver"')
CID_RE = re.compile(r'value="(\d+)" class="cart_cid"')
# Every set page's set dropdown; promo pages carry reprints/parallels (e.g. OP15-075 parallel on promo-op20)
PROMO_RE = re.compile(r'value="(promo-[a-z0-9-]+)"')


def set_slugs(db_path: str) -> list[str]:
    conn = sqlite3.connect(db_path)
    rows = conn.execute("SELECT DISTINCT label FROM packs WHERE label GLOB '[A-Z]*-[0-9]*'").fetchall()
    # Combined labels like OP14-EB04 have no set page of their own
    return sorted({l.lower().replace("-", "") for (l,) in rows if re.fullmatch(r"[A-Z]+-\d+", l)})


def parse_set_page(html: str) -> list[dict]:
    cards = []
    for block in html.split('class="card-product')[1:]:
        alt, price, ver, cid = ALT_RE.search(block), PRICE_RE.search(block), VER_RE.search(block), CID_RE.search(block)
        if not (alt and price and ver and cid):
            missing = [n for n, m in (("card number", alt), ("price", price), ("ver", ver), ("cid", cid)) if not m]
            label = re.search(r'alt="([^"]*)"', block)
            print(f"  skip {label.group(1) if label else '?'}: missing {', '.join(missing)}", file=sys.stderr)
            continue
        cards.append({
            "base_id": alt.group(1),
            "rarity": alt.group(2),
            "name": unescape(alt.group(3)),  # alt text is HTML-escaped (&amp;)
            "cid": f"{ver.group(1)}/{cid.group(1)}",
            "price": int(price.group(1).replace(",", "")),
        })
    return cards


def merge(data: dict, scraped: list[dict], today: str) -> dict:
    cards = data.setdefault("cards", {})
    for s in scraped:
        entries = cards.setdefault(s["base_id"], [])
        entry = next((e for e in entries if e["cid"] == s["cid"]), None)
        if entry is None:
            entry = {"cid": s["cid"], "rarity": s["rarity"], "name": s["name"], "h": []}
            entries.append(entry)
        entry["rarity"], entry["name"] = s["rarity"], s["name"]
        if not entry["h"] or entry["h"][-1][1] != s["price"]:
            entry["h"].append([today, s["price"]])
    data["updated"] = today
    return data


def fetch(slug: str) -> str:
    url = SET_URL.format(slug)
    print(f"[{slug}] GET {url}")
    start = time.monotonic()
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read()
        print(f"[{slug}] HTTP {r.status}, {len(body) / 1024:.0f} KB in {time.monotonic() - start:.1f}s")
        return body.decode("utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sets", nargs="*", help="set slugs like op16 st21 (default: all packs in the DB)")
    ap.add_argument("--db", default=str(ROOT / "optcg.db"))
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    args = ap.parse_args()
    sys.stdout.reconfigure(line_buffering=True)  # stream progress when piped (CI, tail)

    slugs = args.sets or set_slugs(args.db)
    print(f"Scraping {len(slugs)} sets, {DELAY_SECONDS}s apart: {' '.join(slugs)}")
    scraped, failed = [], []
    discover = not args.sets
    for i, slug in enumerate(slugs, 1):  # slugs may grow below; enumerate follows the list
        if i > 1:
            time.sleep(DELAY_SECONDS)
        print(f"({i}/{len(slugs)})", end=" ")
        try:
            html = fetch(slug)
            found = parse_set_page(html)
        except Exception as e:
            print(f"[{slug}] FAILED: {e}", file=sys.stderr)
            failed.append(slug)
            continue
        if discover:
            discover = False
            promos = sorted(set(PROMO_RE.findall(html)) - set(slugs))
            print(f"Adding {len(promos)} promo sets: {' '.join(promos)}")
            slugs += promos
        skipped = html.count('class="card-product') - len(found)
        print(f"[{slug}] parsed {len(found)} cards" + (f" (skipped {skipped} without a card number/price)" if skipped else ""))
        scraped += found

    # Nothing parsed means the site or its markup changed: keep the old history untouched
    if not scraped:
        sys.exit("No prices parsed; not writing.")

    out = Path(args.out)
    data = json.loads(out.read_text()) if out.exists() else {}
    before = {e["cid"]: e["h"][-1][1] for entries in data.get("cards", {}).values() for e in entries if e["h"]}
    merge(data, scraped, date.today().isoformat())

    new = [s for s in scraped if s["cid"] not in before]
    changed = [s for s in scraped if s["cid"] in before and before[s["cid"]] != s["price"]]
    for s in changed:
        old = before[s["cid"]]
        arrow = "▲" if s["price"] > old else "▼"
        print(f"  {arrow} {s['base_id']} {s['rarity']} {s['name']}: ¥{old:,} -> ¥{s['price']:,} ({(s['price'] - old) / old:+.0%})")

    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(
        f"Wrote {out} ({out.stat().st_size / 1024:.0f} KB): {len(scraped)} prices from {len(slugs) - len(failed)}/{len(slugs)} sets, "
        f"{len(new)} new, {len(changed)} changed, {len(scraped) - len(new) - len(changed)} unchanged"
    )
    if failed:
        # Prices from the sets that worked are already saved; fail so CI shows the stale ones
        sys.exit(f"Failed sets (prices kept from last run): {' '.join(failed)}")


if __name__ == "__main__":
    main()
