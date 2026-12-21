import contextlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

import seed


class SeedPackSortOrderTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.TemporaryDirectory()
        self.root = Path(self.tmpdir.name)

        self.pack_sort_file = self.root / "pack_sort_order.txt"
        self.pack_sort_file.write_text(
            "# Pack sort order — newest first. One prefix per line.\n"
            "# When upstream adds a new pack, add it to the TOP of this file.\n"
            "ST-36\n"
            "OP-16\n"
        )

        self.vendor_root = self.root / "vendor" / "punk-records"
        for language in ("english", "english-asia", "japanese"):
            (self.vendor_root / language).mkdir(parents=True, exist_ok=True)

        seed.PACK_SORT_FILE = self.pack_sort_file
        seed.VENDOR = self.vendor_root

        self.conn = sqlite3.connect(":memory:")
        self.conn.execute(
            """
            CREATE TABLE packs (
                id TEXT PRIMARY KEY,
                language TEXT,
                prefix TEXT,
                title TEXT,
                label TEXT,
                raw_title TEXT,
                sort_order INTEGER
            )
            """
        )

    def tearDown(self) -> None:
        self.conn.close()
        self.tmpdir.cleanup()

    def write_packs(self, language: str, label: str) -> None:
        packs_file = self.vendor_root / language / "packs.json"
        packs_file.write_text(
            json.dumps(
                {
                    "001": {
                        "raw_title": f"BOOSTER PACK -{label}- [{label}]",
                        "title_parts": {
                            "label": label,
                            "prefix": "BOOSTER PACK",
                            "title": label,
                        },
                    }
                }
            )
        )

    def test_english_source_does_not_mutate_sort_order(self) -> None:
        self.write_packs("english", "OP-17")

        seed.seed_packs(self.conn, "english")

        self.assertEqual(
            self.pack_sort_file.read_text(),
            "# Pack sort order — newest first. One prefix per line.\n"
            "# When upstream adds a new pack, add it to the TOP of this file.\n"
            "ST-36\n"
            "OP-16\n",
        )

    def test_english_asia_older_pack_is_ignored(self) -> None:
        self.write_packs("english-asia", "ST-30")

        seed.seed_packs(self.conn, "english-asia")

        self.assertEqual(
            self.pack_sort_file.read_text(),
            "# Pack sort order — newest first. One prefix per line.\n"
            "# When upstream adds a new pack, add it to the TOP of this file.\n"
            "ST-36\n"
            "OP-16\n",
        )

    def test_english_asia_new_pack_prepends(self) -> None:
        self.write_packs("english-asia", "OP-17")

        seed.seed_packs(self.conn, "english-asia")

        self.assertEqual(
            self.pack_sort_file.read_text(),
            "# Pack sort order — newest first. One prefix per line.\n"
            "# When upstream adds a new pack, add it to the TOP of this file.\n"
            "OP-17\n"
            "ST-36\n"
            "OP-16\n",
        )

    def test_japanese_new_pack_prepends(self) -> None:
        self.write_packs("japanese", "ST-37")

        seed.seed_packs(self.conn, "japanese")

        self.assertEqual(
            self.pack_sort_file.read_text(),
            "# Pack sort order — newest first. One prefix per line.\n"
            "# When upstream adds a new pack, add it to the TOP of this file.\n"
            "ST-37\n"
            "ST-36\n"
            "OP-16\n",
        )

    def test_new_pack_sorts_first_in_the_run_that_adds_it(self) -> None:
        # english rows already exist (english runs first, adds no labels); english-asia then adds OP-17
        self.conn.execute(
            "INSERT INTO packs (id, language, label) VALUES ('002', 'english', 'OP-17'), ('003', 'english', 'OP-16')"
        )
        self.write_packs("english-asia", "OP-17")
        seed.seed_packs(self.conn, "english-asia")

        seed.update_pack_sort_orders(self.conn)

        rows = dict(self.conn.execute("SELECT language || ':' || label, sort_order FROM packs"))
        self.assertEqual(rows, {"english:OP-17": 0, "english-asia:OP-17": 0, "english:OP-16": 2})


class SeedJunctionTests(unittest.TestCase):
    def test_japanese_only_card_gets_colors_and_shared_card_keeps_english_types(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "order.txt").write_text("")
        seed.PACK_SORT_FILE = root / "order.txt"
        seed.VENDOR = root / "vendor"
        cards = {
            "english": [{"id": "OP01-001", "pack_id": "p1", "name": "Zoro", "colors": ["Red"], "attributes": ["Slash"], "types": ["Straw Hat Crew"]}],
            "japanese": [
                {"id": "OP01-001", "pack_id": "p1", "name": "ゾロ", "colors": ["Red"], "attributes": ["Slash"], "types": ["麦わらの一味"]},
                {"id": "P-120", "pack_id": "p1", "name": "サンジ", "colors": ["Yellow"], "attributes": ["Strike"], "types": ["空島"]},
            ],
        }
        for language, data in cards.items():
            (seed.VENDOR / language / "data").mkdir(parents=True)
            (seed.VENDOR / language / "packs.json").write_text(json.dumps({"p1": {"raw_title": ""}}))
            (seed.VENDOR / language / "data" / "p1.json").write_text(json.dumps(data))
        conn = seed.create_database(str(root / "t.db"))
        self.addCleanup(conn.close)
        for i, language in enumerate(cards):
            existing = None if i == 0 else {r[0] for r in conn.execute("SELECT id FROM cards")}
            seed.seed_cards(conn, language, seed.seed_packs(conn, language), {}, i == 0, existing)

        self.assertEqual(conn.execute("SELECT color FROM card_colors WHERE card_id = 'P-120'").fetchall(), [("Yellow",)])
        self.assertEqual(conn.execute("SELECT type FROM card_types WHERE card_id = 'OP01-001'").fetchall(), [("Straw Hat Crew",)])


class EnglishTextTests(unittest.TestCase):
    def test_japanese_only_rows_get_english_text(self) -> None:
        with contextlib.closing(sqlite3.connect(":memory:")) as conn:
            conn.executescript(seed.SCHEMA_FILE.read_text())
            conn.executemany(
                "INSERT INTO cards (id, base_id, name, rarity, category, effect, types_json) VALUES (?, ?, ?, '', '', ?, ?)",
                [
                    ("ST01-004", "ST01-004", "Sanji", "Draw 1.", '["Navy"]'),
                    ("ST01-004_p1", "ST01-004", "サンジ", "1枚引く。", '["海軍"]'),
                    ("P-120", "P-120", "サンジ", "2枚引く。", '["海軍", "新種"]'),
                ],
            )
            conn.executemany(
                "INSERT INTO card_translations (card_id, language, name, effect, trigger_text, types_json) VALUES (?, 'japanese', 'サンジ', '', '', ?)",
                [("ST01-004", '["海軍"]'), ("P-120", '["海軍", "新種"]')],
            )
            conn.executemany("INSERT INTO card_types VALUES (?, ?)", [("ST01-004", "Navy"), ("ST01-004", "海軍"), ("P-120", "海軍")])
            seed.add_english_text(conn)
            self.assertEqual(
                conn.execute("SELECT id, name, effect, types_json FROM cards ORDER BY id").fetchall(),
                [
                    ("P-120", "Sanji", "2枚引く。", '["Navy", "新種"]'),
                    ("ST01-004", "Sanji", "Draw 1.", '["Navy"]'),
                    ("ST01-004_p1", "Sanji", "Draw 1.", '["Navy"]'),
                ],
            )
            self.assertEqual(sorted(conn.execute("SELECT * FROM card_types").fetchall()), [("P-120", "Navy"), ("ST01-004", "Navy")])


if __name__ == "__main__":
    unittest.main()
