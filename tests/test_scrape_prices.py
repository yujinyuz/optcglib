import contextlib
import io
import unittest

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


if __name__ == "__main__":
    unittest.main()
