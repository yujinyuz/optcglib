import contextlib
import io
import sqlite3
import tempfile
import unittest
from unittest import mock

import scrape_prices

BLOCK = '''<div class="card-product position-relative mt-4  "><a href="x"><div class="position-relative product-img">
<img src="x.jpg" alt="OP16-001 {rarity} {name}" class="card img-fluid"/></div></a>
<strong
class="d-block text-end {cls}">
{price} 円
</strong>
<input type="hidden" value="op16" class="cart_ver">
<input type="hidden" value="{cid}" class="cart_cid">
'''

PAGE = (
    BLOCK.format(rarity="L", name="エース&amp;サボ", cls="", price="480", cid="10001")
    + BLOCK.format(rarity="P-L", name="エース(パラレル)", cls=" text-danger", price="2,980", cid="10002")
    + BLOCK.format(rarity="-", name="ドン!!カード", cls="", price="50", cid="10149").replace("OP16-001 ", "- ")
)


class ScrapePricesTests(unittest.TestCase):
    def test_parse_set_page(self) -> None:
        cards = scrape_prices.parse_set_page(PAGE)
        self.assertEqual(
            [(c["base_id"], c["rarity"], c["cid"], c["price"]) for c in cards],
            [("OP16-001", "L", "op16/10001", 480), ("OP16-001", "P-L", "op16/10002", 2980)],
        )
        self.assertEqual(cards[0]["name"], "エース&サボ")

    def test_parse_set_page_logs_skipped_cards(self) -> None:
        no_price = BLOCK.format(rarity="SR", name="ルフィ", cls="", price="", cid="10003").replace("OP16-001", "OP16-002")
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            cards = scrape_prices.parse_set_page(PAGE + no_price)
        self.assertEqual(len(cards), 2)
        self.assertEqual(
            err.getvalue().splitlines(),
            ["  skip - - ドン!!カード: missing card number", "  skip OP16-002 SR ルフィ: missing price"],
        )

    def scrape(self, *pages: object) -> tuple[list[str], int, bool, int]:
        quiet = contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO())
        with mock.patch.object(scrape_prices, "fetch", side_effect=pages) as fetch, mock.patch("time.sleep"), quiet[0], quiet[1]:
            cards, read, complete = scrape_prices.scrape([])
        return [c["cid"] for c in cards], read, complete, fetch.call_count

    def test_scrape_reads_until_an_empty_page(self) -> None:
        page2 = PAGE.replace("op16", "op17")
        cids = ["op16/10001", "op16/10002", "op17/10001", "op17/10002"]
        self.assertEqual(self.scrape(PAGE, page2, "<html>"), (cids, 2, True, 3))

    def test_scrape_retries_once_then_keeps_earlier_pages(self) -> None:
        err = OSError("timeout")
        cids = ["op16/10001", "op16/10002"]
        self.assertEqual(self.scrape(err, PAGE, err, "<html>"), (cids, 1, True, 4))
        self.assertEqual(self.scrape(PAGE, err, err), (cids, 1, False, 3))

    def test_merge_appends_only_on_change(self) -> None:
        cards = scrape_prices.parse_set_page(PAGE)
        data = scrape_prices.merge({}, cards, "2026-01-01")
        scrape_prices.merge(data, cards, "2026-01-08")
        cards[1]["price"] = 3500
        scrape_prices.merge(data, cards, "2026-01-15")
        base, parallel = data["cards"]["OP16-001"]
        self.assertEqual(base["h"], [["2026-01-01", 480]])
        self.assertEqual(parallel["h"], [["2026-01-01", 2980], ["2026-01-15", 3500]])
        self.assertEqual(data["updated"], "2026-01-15")
        cards[0]["price"] = 500
        scrape_prices.merge(data, cards[:1], "2026-01-22", everything=False)
        self.assertEqual(base["h"][-1], ["2026-01-22", 500])
        self.assertEqual(data["updated"], "2026-01-15")

    def test_english_name(self) -> None:
        for name, card_name, expected in [
            ("ボア・ハンコック(パラレル)", "Boa Hancock", "Boa Hancock (Parallel)"),
            ("チョッパー(パラレル)(スーパーパラレル)", "Chopper", "Chopper (Parallel) (Super Parallel)"),
            ("Mr.2・ボン・クレー(ベンサム)(パラレル/箔押し)", "Mr.2.Bon.Kurei(Bentham)", "Mr.2.Bon.Kurei(Bentham) (Parallel / Foil Stamped)"),
            ("シャンクス(交流会 2025年7月開催記念品)", "Shanks", "Shanks (Meetup Jul 2025 Commemorative)"),
            ("カイドウ（プロモーションパックEX Vol.9）", "Kaido", "Kaido (Promotion Pack EX Vol.9)"),
            ("ルフィ(新ラベル)", None, "ルフィ (新ラベル)"),
        ]:
            with self.subTest(name):
                self.assertEqual(scrape_prices.english_name(name, card_name), expected)

    def test_add_english_names_borrows_missing_names(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            db = f"{tmp}/t.db"
            with contextlib.closing(sqlite3.connect(db)) as conn:
                conn.execute("CREATE TABLE cards (id TEXT, name TEXT)")
                conn.executemany("INSERT INTO cards VALUES (?, ?)", [("ST01-004", "Sanji"), ("P-120", "サンジ")])
                conn.commit()
            data = {"cards": {"ST01-004": [{"name": "サンジ"}], "P-120": [{"name": "サンジ(パラレル)"}]}}
            scrape_prices.add_english_names(data, db)
        self.assertEqual(data["cards"]["P-120"][0]["name_en"], "Sanji (Parallel)")


if __name__ == "__main__":
    unittest.main()
