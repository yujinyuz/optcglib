#!/usr/bin/env python3
"""
Scrape Yuyu-tei sell prices (JPY) and append them to a price history.

Usage:
    python3 scrape_prices.py [--sets op16 st21] [--db optcg.db] [--out app/public/prices.json]

Pages through the site's search (600 listings each), spaced out to stay polite. A price point is only
appended when it differs from the last one recorded for that printing.
"""

import argparse
import gzip
import calendar
import json
import re
import sqlite3
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from html import unescape
from datetime import date
from pathlib import Path

from seed import JAPANESE_RE

ROOT = Path(__file__).parent
DEFAULT_OUT = ROOT / "app" / "public" / "prices.json"
SEARCH_URL = "https://yuyu-tei.jp/sell/opc/s/search?"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
DELAY_SECONDS = 3

ALT_RE = re.compile(r'alt="([A-Z0-9]+-\d+)\s+(\S+)\s+([^"]*)"\s+class="card')
PRICE_RE = re.compile(r'class="d-block text-end[^"]*">\s*([\d,]+)\s*円')
VER_RE = re.compile(r'value="([^"]+)" class="cart_ver"')
CID_RE = re.compile(r'value="(\d+)" class="cart_cid"')

# Phrases in the bracketed part of listing names; combined labels are translated piece by piece
PHRASES = {
    "パラレル": "Parallel", "スーパーパラレル": "Super Parallel", "特別パラレル": "Special Parallel",
    "描き下ろしパラレル": "New Art Parallel", "金パラレル": "Gold Parallel", "銀パラレル": "Silver Parallel",
    "レッド": "Red", "海賊団": "Pirate Crew", "神の騎士団": "Holy Knights", "オーバーフレーム": "Over-frame",
    "箔押し": "Foil Stamped", "ラメフォイル": "Glitter Foil", "海賊旗フォイル": "Jolly Roger Foil",
    "ホロ": "Holo", "ホロあり": "Holo", "ホロなし": "Non-Holo", "刻印あり": "Stamped", "刻印なし": "No Stamp",
    "サイン入り": "Signed", "左側": "Left", "中央": "Center", "右側": "Right",
    "イラスト修正前版": "Original Art", "イラスト修正版": "Corrected Art",
    "テキスト修正前版": "Original Text", "テキスト修正後版": "Corrected Text",
    "エラッタ前": "Pre-errata", "エラッタ後": "Post-errata", "日本語版": "Japanese ver.",
    "プロモーションパック": "Promotion Pack", "プロモーションカードセット": "Promotion Card Set",
    "スタンダードバトルパック": "Standard Battle Pack", "プレミアムカードコレクション": "Premium Card Collection",
    "ベストセレクション": "Best Selection", "リーダーコレクション": "Leader Collection",
    "リミテッドカードコレクション": "Limited Card Collection", "リミテッドエディション": "Limited Edition",
    "デラックスエディション": "Deluxe Edition", "ガールズエディション": "Girls Edition",
    "25周年エディション": "25th Anniversary Edition", "ストレージボックスセット": "Storage Box Set",
    "スタートデッキ": "Starter Deck", "エース&サボ&ルフィ": "Ace & Sabo & Luffy", "オフィシャル": "Official",
    "プレイマット": "Playmat", "カードセット": "Card Set", "サウンドローダー": "Sound Loader",
    "フラッグシップバトル": "Flagship Battle", "チャンピオンシップ": "Championship", "セット": "Set",
    "エクストラグランドバトル": "Extra Grand Battle", "8パックバトル": "8-Pack Battle",
    "フレンドタッグ": "Friend Tag", "交流会": "Meetup", "開催": "", "記念品": "Commemorative", "記念": "Commemorative",
    "優勝記念品": "Winner Prize", "ベスト8記念品": "Top 8 Prize", "来場": "Visitor",
    "来場者特典": "Visitor Bonus", "入場者プレゼント": "Theater Gift", "購入者特典": "Purchase Bonus",
    "3周年!ワンピースカードトレジャーキャンペーン": "3rd Anniversary Treasure Campaign",
    "4周年!四皇トレジャーゲットキャンペーン": "4th Anniversary Four Emperors Treasure Campaign",
    "始めようキャンペーン": "Let's Start Campaign", "タイアップ": "Tie-up", "ゲット": "Get", "キャンペーン": "Campaign",
    "コラボ": "Collab", "セブンイレブン": "7-Eleven", "ラウンドワン": "Round1", "モスバーガー": "MOS Burger",
    "一番くじ": "Ichiban Kuji", "Vジャンプ": "V Jump", "最強ジャンプ": "Saikyo Jump",
    "週刊少年ジャンプ": "Weekly Shonen Jump", "ジャンプ": "Jump", "ワンピース・マガジン": "ONE PIECE magazine",
    "付録": "Insert", "応募者全員サービス": "Mail-in", "応募者全員大サービス": "Mail-in",
    "ウタ": "Uta", "ネフェルタリ・ビビ": "Nefeltari Vivi", "バロックワークス": "Baroque Works", "麦わらの一味": "Straw Hat Crew",
}
# Longest first, so スーパーパラレル wins over パラレル
PHRASE_RE = re.compile("|".join(map(re.escape, sorted(PHRASES, key=len, reverse=True))))
# Character aliases, already part of the English card name: Mr.2.Bon.Kurei(Bentham)
ALIASES = {
    "ベンサム", "ギャルディーノ", "ダズ・ボーネス", "ミキータ", "ザラ", "ジェム", "マリアンヌ", "ドロフィー", "ベーブ", "ニョン婆", "茶ひげ", "クロコダイル",
}
MONTH_RE = re.compile(r"(?:(\d{4})年)?(1[0-2]|[1-9])月((?:特大)?号)?")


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


def merge(data: dict, scraped: list[dict], today: str, everything: bool = True) -> dict:
    """`everything`: all listings were read. A partial scrape keeps the old "updated" date, which the app shows for every price."""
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
    if everything or "updated" not in data:
        data["updated"] = today
    return data


def translate_label(label: str) -> str:
    def month(m: re.Match) -> str:
        return " ".join(filter(None, ("", calendar.month_abbr[int(m[2])], m[1], m[3] and "issue", " ")))

    label = MONTH_RE.sub(month, label)
    label = re.sub(r"(\d{4})年", r"\1 ", label)
    label = re.sub(r"(\d+)号", r" #\1 ", label)
    label = PHRASE_RE.sub(lambda m: f" {PHRASES[m[0]]} ", label)
    return re.sub(r" -$", "-", " ".join(label.split()))


def japanese_name(name: str) -> str:
    return unicodedata.normalize("NFKC", name).split("(")[0].strip()  # full-width brackets and letters


def english_name(name: str, card_name: str | None) -> str:
    """ボア・ハンコック(パラレル) -> Boa Hancock (Parallel). Unknown parts stay Japanese."""
    found = re.findall(r"\(([^()]*)\)", unicodedata.normalize("NFKC", name))
    labels = [translate_label(l) for l in found if l not in ALIASES]
    return " ".join([card_name or japanese_name(name), *(f"({l})" for l in labels)])


def add_english_names(data: dict, db_path: str) -> None:
    conn = sqlite3.connect(db_path)
    # Some promos only have a Japanese name in the DB; borrow it from another card of the same character
    names = {i: n for i, n in conn.execute("SELECT id, name FROM cards") if not JAPANESE_RE.search(n)}
    by_japanese = {japanese_name(e["name"]): names[b] for b, entries in data["cards"].items() if b in names for e in entries}
    untranslated = set()
    for base_id, entries in data["cards"].items():
        for e in entries:
            e["name_en"] = english_name(e["name"], names.get(base_id) or by_japanese.get(japanese_name(e["name"])))
            if JAPANESE_RE.search(e["name_en"]):
                untranslated.add(f"{base_id} {e['name_en']}")
    for name in sorted(untranslated):
        print(f"  untranslated: {name}", file=sys.stderr)


def fetch(page: int, sets: list[str]) -> str:
    query = [("search_word", ""), *(("vers[]", s) for s in sets), ("page", page)]
    url = SEARCH_URL + urllib.parse.urlencode(query)
    print(f"[page {page}] GET {url}")
    start = time.monotonic()
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read()
        print(f"[page {page}] HTTP {r.status}, {len(body) / 1024:.0f} KB in {time.monotonic() - start:.1f}s")
        if r.headers.get("Content-Encoding") == "gzip":
            body = gzip.decompress(body)
    html = body.decode("utf-8")
    # A maintenance page has no cards either; don't mistake it for the end of the results
    if 'name="vers[]"' not in html:
        raise ValueError("not a search results page")
    return html


def scrape(sets: list[str]) -> tuple[list[dict], int, bool]:
    """Read result pages until an empty one. Returns the listings, pages read, and whether it got to the end."""
    scraped, page, retried = [], 1, False
    while True:
        try:
            html = fetch(page, sets)
        except Exception as e:
            print(f"[page {page}] FAILED: {e}", file=sys.stderr)
            if retried:
                return scraped, page - 1, False
            retried = True
            time.sleep(DELAY_SECONDS)
            continue
        blocks = html.count('class="card-product')
        if not blocks:
            return scraped, page - 1, True
        found = parse_set_page(html)
        skipped = blocks - len(found)
        print(f"[page {page}] parsed {len(found)} cards" + (f" (skipped {skipped} without a card number/price)" if skipped else ""))
        scraped += found
        page, retried = page + 1, False
        time.sleep(DELAY_SECONDS)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sets", nargs="*", help="set slugs like op16 st21 (default: everything)")
    ap.add_argument("--db", default=str(ROOT / "optcg.db"))
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    args = ap.parse_args()
    sys.stdout.reconfigure(line_buffering=True)  # stream progress when piped (CI, tail)

    print(f"Scraping {' '.join(args.sets) if args.sets else 'all sets'}, {DELAY_SECONDS}s between pages")
    scraped, pages, complete = scrape(args.sets or [])

    # Nothing parsed means the site or its markup changed: keep the old history untouched
    if not scraped:
        sys.exit("No prices parsed; not writing.")

    out = Path(args.out)
    data = json.loads(out.read_text()) if out.exists() else {}
    before = {e["cid"]: e["h"][-1][1] for entries in data.get("cards", {}).values() for e in entries if e["h"]}
    merge(data, scraped, date.today().isoformat(), everything=complete and not args.sets)
    add_english_names(data, args.db)

    new = [s for s in scraped if s["cid"] not in before]
    changed = [s for s in scraped if s["cid"] in before and before[s["cid"]] != s["price"]]
    for s in changed:
        old = before[s["cid"]]
        arrow = "▲" if s["price"] > old else "▼"
        print(f"  {arrow} {s['base_id']} {s['rarity']} {s['name']}: ¥{old:,} -> ¥{s['price']:,} ({(s['price'] - old) / old:+.0%})")

    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    print(
        f"Wrote {out} ({out.stat().st_size / 1024:.0f} KB): {len(scraped)} prices from {pages} pages, "
        f"{len(new)} new, {len(changed)} changed, {len(scraped) - len(new) - len(changed)} unchanged"
    )
    if not complete:
        # Prices from the pages that worked are already saved; fail so CI shows the stale ones
        sys.exit(f"Stopped at page {pages + 1}: later prices kept from last run")


if __name__ == "__main__":
    main()
