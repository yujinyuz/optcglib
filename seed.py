#!/usr/bin/env python3
"""
Seed an SQLite database for One Piece TCG from a local clone of Punk Records.

English is the primary source (most complete card set).
English-Asia fills gaps for cards not yet available in English (e.g. ST30)
and adds <br> line breaks to existing effects. Japanese adds translations,
images and pack memberships, and rows for Japanese-only cards.

Usage:
    python seed.py [--languages english english-asia japanese] [--db optcg.db] [--clean]

No external dependencies required — reads from vendor/punk-records.
"""

import argparse
import html
import json
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).parent
VENDOR = ROOT / "vendor" / "punk-records"
DEFAULT_LANGUAGES = ["english", "english-asia", "japanese"]
DEFAULT_DB = "optcg.db"
SCHEMA_FILE = ROOT / "schema.sql"
PACK_SORT_FILE = ROOT / "pack_sort_order.txt"
JAPANESE_RE = re.compile(r"[ぁ-ヿ一-鿿]")


SORT_ORDER_SOURCE_LANGUAGES = {"english-asia", "japanese"}


def load_pack_sort_order(pack_sort_file: Path | None = None) -> list[str]:
    """Load pack sort order from pack_sort_order.txt (newest first)."""
    if pack_sort_file is None:
        pack_sort_file = PACK_SORT_FILE
    if not pack_sort_file.exists():
        return []
    with open(pack_sort_file) as f:
        return [line.strip() for line in f if line.strip() and not line.lstrip().startswith("#")]


def parse_pack_label(label: str) -> tuple[str, int] | None:
    """Parse a pack label into a family and release number."""
    m = re.match(r"^(OP|ST|EB|PRB)-(\d+)$", label)
    if m:
        return m.group(1), int(m.group(2))

    m = re.match(r"^OP(\d+)-EB(\d+)$", label)
    if m:
        return "OP", int(m.group(1))

    return None


def insert_pack_label_into_sort_order(
    label: str, pack_sort_file: Path | None = None
) -> bool:
    """Insert a new pack label into pack_sort_order.txt if it is missing.

    Only inserts source packs newer than the current newest pack for that family.
    """
    if not label:
        return False
    if pack_sort_file is None:
        pack_sort_file = PACK_SORT_FILE
    current = load_pack_sort_order(pack_sort_file)
    if label in current:
        return False

    parsed_label = parse_pack_label(label)
    if not parsed_label:
        return False

    family, release_number = parsed_label
    family_releases = [
        parsed_existing[1]
        for existing in current
        if (parsed_existing := parse_pack_label(existing)) and parsed_existing[0] == family
    ]
    if family_releases and release_number <= max(family_releases):
        return False

    with open(pack_sort_file, "r") as f:
        lines = f.readlines()

    insert_at = 0
    for i, line in enumerate(lines):
        if line.strip().startswith("#"):
            insert_at = i + 1
        else:
            break

    lines.insert(insert_at, f"{label}\n")
    with open(pack_sort_file, "w") as f:
        f.writelines(lines)
    print(f"  Added {label} to pack_sort_order.txt")
    return True


# Base sort values for pack prefix types (higher = sorted later)
PREFIX_BASE: dict[str, int] = {"OP": 1000, "ST": 2000, "EB": 3000, "PRB": 4000}


def decode_html(text: str) -> str:
    """Decode HTML entities in text (e.g. &amp; -> &)."""
    return html.unescape(text) if text else text


def extract_label_from_raw_title(raw_title: str) -> str:
    """Extract pack label like OP-01 or ST-30 from raw title brackets."""
    if not raw_title:
        return ""
    # Match [LABEL] or 【LABEL】
    m = re.search(r"[\[【]([A-Z0-9\-]+)[\]】]", raw_title)
    return m.group(1) if m else ""


def compute_pack_sort_order(label: str, pack_order: list[str]) -> int:
    """Derive a sort order from a pack label.

    Earlier entries in pack_sort_order.txt take precedence.
    Unlisted labels get an auto-derived value; unrecognised labels fall back to 999.
    """
    if not label:
        return 999

    try:
        return pack_order.index(label)
    except ValueError:
        pass

    # OP-##, ST-##, EB-##, PRB-##  →  base - num*10 (so newer packs sort first)
    m = re.match(r"^(OP|ST|EB|PRB)-(\d+)$", label)
    if m:
        return PREFIX_BASE[m.group(1)] - int(m.group(2)) * 10

    # Edge-case labels like OP14-EB04, OP15-EB04
    m = re.match(r"^OP(\d+)-EB(\d+)$", label)
    if m:
        return 1000 - int(m.group(1)) * 10

    return 999


def load_json(path: Path):
    """Load and parse a local JSON file."""
    with open(path) as f:
        return json.load(f)


def create_database(db_path: str, clean: bool = False):
    """Create the SQLite database with the schema."""
    if clean and Path(db_path).exists():
        Path(db_path).unlink()
        # Also remove WAL companion files so SQLite doesn't see stale data
        for suffix in ("-wal", "-shm"):
            wal = Path(db_path + suffix)
            if wal.exists():
                wal.unlink()

    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA foreign_keys = ON")

    schema_sql = SCHEMA_FILE.read_text()
    conn.executescript(schema_sql)
    conn.commit()
    return conn


def seed_packs(conn: sqlite3.Connection, language: str) -> dict:
    """Insert pack data for a language from local files."""
    print(f"  Loading packs for {language}...")
    packs: dict = load_json(VENDOR / language / "packs.json")

    inserted = 0
    for pack_id, pack in packs.items():
        label = decode_html(pack.get("title_parts", {}).get("label") or "")
        if not label:
            label = extract_label_from_raw_title(decode_html(pack.get("raw_title", "")))
        # sort_order is set later by update_pack_sort_orders, once every
        # language has had its chance to add new labels to pack_sort_order.txt
        conn.execute(
            """INSERT OR REPLACE INTO packs (id, language, prefix, title, label, raw_title)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (
                pack_id,
                language,
                decode_html(pack.get("title_parts", {}).get("prefix") or ""),
                decode_html(pack.get("title_parts", {}).get("title") or ""),
                label,
                decode_html(pack.get("raw_title", "")),
            ),
        )
        if language in SORT_ORDER_SOURCE_LANGUAGES:
            insert_pack_label_into_sort_order(label)
        inserted += 1

    conn.commit()
    print(f"  Inserted {inserted} packs for {language}")
    return packs


def load_all_cards(languages: list[str]) -> list[dict]:
    """Load every card from every language into a single flat list."""
    all_cards: list[dict] = []
    for language in languages:
        packs_file = VENDOR / language / "packs.json"
        if not packs_file.exists():
            continue
        packs = load_json(packs_file)
        data_dir = VENDOR / language / "data"
        for pack_id in packs:
            card_file = data_dir / f"{pack_id}.json"
            if not card_file.exists():
                continue
            all_cards.extend(load_json(card_file))
    return all_cards


def build_block_number_map(languages: list[str]) -> dict[str, int | None]:
    """Build a mapping of card_id -> block_number from all available source data.

    If ANY variant of a base card has a null block_number, ALL variants of that
    base card are treated as Block X (returned as None).
    """
    all_cards = load_all_cards(languages)

    # Collect block numbers per base_id from every card variant
    base_blocks: dict[str, list[int | None]] = {}
    for card in all_cards:
        bn = card.get("block_number")
        base_id = card["id"].split("_")[0] if "_" in card["id"] else card["id"]
        if base_id not in base_blocks:
            base_blocks[base_id] = []
        base_blocks[base_id].append(bn)

    # Resolve block number per base_id
    # If ANY variant is null, the whole card is Block X (None)
    base_block_map: dict[str, int | None] = {}
    for base_id, bns in base_blocks.items():
        if any(bn is None for bn in bns):
            base_block_map[base_id] = None
        else:
            # All variants have a number — use the first non-None
            base_block_map[base_id] = next(bn for bn in bns if bn is not None)

    # Build variant-level map from base_id resolution (single pass)
    block_map: dict[str, int | None] = {}
    for card in all_cards:
        base_id = card["id"].split("_")[0] if "_" in card["id"] else card["id"]
        if card["id"] not in block_map:
            block_map[card["id"]] = base_block_map.get(base_id)

    print(f"  Built block_number map: {len(block_map)} cards")
    return block_map


def merge_english_asia_effects(
    conn: sqlite3.Connection, card_id: str, canonical: dict
) -> bool:
    """Update effect/trigger_text from english-asia data when it contains <br> tags.

    The english source sometimes lacks line-break formatting that english-asia has.
    Returns True if an update was made.
    """
    ea_effect = canonical.get("effect") or ""
    ea_trigger = canonical.get("trigger") or ""
    if "<br>" not in ea_effect and "<br>" not in ea_trigger:
        return False

    existing = conn.execute(
        "SELECT effect, trigger_text FROM cards WHERE id = ?",
        (card_id,),
    ).fetchone()
    if not existing:
        return False

    new_effect = decode_html(ea_effect) if "<br>" in ea_effect else existing[0]
    new_trigger = decode_html(ea_trigger) if "<br>" in ea_trigger else existing[1]

    if new_effect == existing[0] and new_trigger == existing[1]:
        return False

    conn.execute(
        "UPDATE cards SET effect = ?, trigger_text = ? WHERE id = ?",
        (new_effect, new_trigger, card_id),
    )
    return True


def seed_cards(
    conn: sqlite3.Connection,
    language: str,
    packs: dict,
    block_map: dict[str, int | None],
    is_primary: bool,
    existing_ids: set[str] | None = None,
):
    """Insert card data for all packs in a language from local files.

    Each card (base + variants) gets its own row in the cards table with a
    base_id column for grouping. No parallel_json needed.

    All card IDs are inserted into card_packs, card_images, junction tables,
    and FTS.

    existing_ids: set of base_ids that already exist before this pass
                  (used by english-asia to identify gap-fill cards)
    """
    total_cards = 0
    new_base_cards = 0
    data_dir = VENDOR / language / "data"

    # --- Pass 1: collect all cards from this language ---
    all_cards: list[dict] = []
    for pack_id in packs:
        card_file = data_dir / f"{pack_id}.json"
        if not card_file.exists():
            print(f"    Skipping {pack_id} (file not found)")
            continue
        all_cards.extend(load_json(card_file))

    # --- Pass 2: determine canonical data per base_id ---
    # For primary/gap-fill languages, insert rows into cards table.
    # Pick canonical card data (prefer non-parallel variants for name/effect/etc).
    base_cards: dict[str, dict] = {}
    for card in all_cards:
        card_id = card["id"]
        base_id = card_id.split("_")[0] if "_" in card_id else card_id
        if base_id not in base_cards:
            base_cards[base_id] = card
        if card_id == base_id:
            base_cards[base_id] = card

    # Insert every card as its own row (only for primary or gap-fill)
    inserted: set[str] = set()
    for card in all_cards:
        card_id = card["id"]
        base_id = card_id.split("_")[0] if "_" in card_id else card_id

        canonical = base_cards[base_id]

        if not is_primary:
            # Skip languages that don't contribute card data
            if language not in ("english-asia", "japanese"):
                continue

            # Card already exists from primary source — only english-asia may
            # contribute <br>-formatted effect/trigger improvements
            if existing_ids and card_id in existing_ids:
                if language == "english-asia":
                    merge_english_asia_effects(conn, card_id, canonical)
                continue

        if card_id in block_map:
            block_number = block_map[card_id]
        elif base_id in block_map:
            block_number = block_map[base_id]
        else:
            block_number = canonical.get("block_number")

        cursor = conn.execute(
            """INSERT OR REPLACE INTO cards
               (id, base_id, name, rarity, category, cost, power, counter, effect, trigger_text, block_number, colors_json, attributes_json, types_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                card_id,
                base_id,
                decode_html(canonical.get("name", "")),
                card.get("rarity", ""),
                canonical.get("category", ""),
                canonical.get("cost"),
                # Character cards should always have a power value; upstream
                # data sometimes has null — default to 0.
                canonical.get("power")
                if canonical.get("power") is not None
                or canonical.get("category") != "Character"
                else 0,
                canonical.get("counter"),
                decode_html(canonical.get("effect") or ""),
                decode_html(canonical.get("trigger") or ""),
                block_number,
                json.dumps(canonical.get("colors", [])),
                json.dumps(canonical.get("attributes", [])),
                json.dumps([decode_html(t) for t in canonical.get("types", [])], ensure_ascii=False),
            ),
        )
        inserted.add(card_id)
        if cursor.rowcount > 0:
            new_base_cards += 1

    # --- Pass 3: insert ALL individual cards into auxiliary tables ---
    for card in all_cards:
        card_id = card["id"]
        card_pack_id = card.get("pack_id", card.get("pack", "unknown"))
        base_id = card_id.split("_")[0] if "_" in card_id else card_id

        # English-asia fills gaps only — skip if english already had this card
        # (check card_id, not base_id, so _p variants get through)
        if language == "english-asia" and existing_ids and card_id in existing_ids:
            continue

        # Pack membership (all languages, all variants)
        conn.execute(
            "INSERT OR IGNORE INTO card_packs (card_id, pack_id, language) VALUES (?, ?, ?)",
            (card_id, card_pack_id, language),
        )

        # Image URLs (all languages, all variants)
        conn.execute(
            """INSERT OR REPLACE INTO card_images
               (card_id, language, img_url, img_full_url)
               VALUES (?, ?, ?, ?)""",
            (card_id, language, card.get("img_url", ""), card.get("img_full_url", "")),
        )

        # Junction tables: for every card this pass put in `cards` (incl. Japanese-only promos)
        if card_id in inserted:
            for color in card.get("colors", []):
                conn.execute(
                    "INSERT OR IGNORE INTO card_colors (card_id, color) VALUES (?, ?)",
                    (base_id, color),
                )

            for attribute in card.get("attributes", []):
                conn.execute(
                    "INSERT OR IGNORE INTO card_attributes (card_id, attribute) VALUES (?, ?)",
                    (base_id, attribute),
                )

            for card_type in card.get("types", []):
                conn.execute(
                    "INSERT OR IGNORE INTO card_types (card_id, type) VALUES (?, ?)",
                    (base_id, card_type),
                )

        # Translations: store non-primary language text
        if not is_primary and language != "english":
            conn.execute(
                """INSERT OR IGNORE INTO card_translations (card_id, language, name, effect, trigger_text, types_json)
                   VALUES (?, ?, ?, ?, ?, ?)""",
                (
                    base_id,
                    language,
                    decode_html(card.get("name", "")),
                    decode_html(card.get("effect") or ""),
                    decode_html(card.get("trigger") or ""),
                    json.dumps([decode_html(t) for t in card.get("types", [])], ensure_ascii=False),
                ),
            )

        total_cards += 1

    conn.commit()
    print(f"  {language}: {total_cards} cards processed, {new_base_cards} new unique")
    return total_cards, new_base_cards


def add_english_text(conn: sqlite3.Connection):
    """Give rows that only exist in the Japanese source English text.

    Alternate arts copy their English base card. Japanese-only cards get the name and
    types other cards use for the same Japanese ones; their effect stays Japanese.
    """
    names, types = defaultdict(Counter), defaultdict(Counter)
    for jp_name, jp_types, name, en_types in conn.execute(
        """SELECT t.name, t.types_json, c.name, c.types_json
           FROM card_translations t JOIN cards c ON c.id = t.card_id
           WHERE t.language = 'japanese'"""
    ):
        if not JAPANESE_RE.search(name):
            names[jp_name][name] += 1
        jp_list, en_list = json.loads(jp_types), json.loads(en_types)
        if len(jp_list) == len(en_list):
            for jp, en in zip(jp_list, en_list):
                if not JAPANESE_RE.search(en):
                    types[jp][en] += 1

    def english(known: dict[str, Counter], text: str) -> str:
        if not JAPANESE_RE.search(text) or text not in known:
            return text
        return known[text].most_common(1)[0][0]

    for card_id, name, types_json in conn.execute("SELECT id, name, types_json FROM cards WHERE id = base_id").fetchall():
        if JAPANESE_RE.search(name + types_json):
            en_types = [english(types, t) for t in json.loads(types_json)]
            conn.execute(
                "UPDATE cards SET name = ?, types_json = ? WHERE id = ?",
                (english(names, name), json.dumps(en_types, ensure_ascii=False), card_id),
            )

    for card_id, base_id, name, types_json in conn.execute("SELECT id, base_id, name, types_json FROM cards WHERE id != base_id").fetchall():
        if JAPANESE_RE.search(name + types_json):
            conn.execute(
                """UPDATE cards SET (name, effect, trigger_text, types_json) =
                       (SELECT name, effect, trigger_text, types_json FROM cards WHERE id = ?)
                   WHERE id = ? AND EXISTS (SELECT 1 FROM cards WHERE id = ?)""",
                (base_id, card_id, base_id),
            )

    for card_id, card_type in conn.execute("SELECT card_id, type FROM card_types").fetchall():
        en_type = english(types, card_type)
        if en_type != card_type:
            conn.execute("DELETE FROM card_types WHERE card_id = ? AND type = ?", (card_id, card_type))
            conn.execute("INSERT OR IGNORE INTO card_types (card_id, type) VALUES (?, ?)", (card_id, en_type))
    conn.commit()

    left = [i for i, name in conn.execute("SELECT id, name FROM cards") if JAPANESE_RE.search(name)]
    print(f"  Cards without an English name: {', '.join(left) or 'none'}")


def rebuild_fts_index(conn: sqlite3.Connection):
    """Rebuild cards_fts to include base card text + all translations."""
    conn.execute("DELETE FROM cards_fts")
    conn.execute("""
        INSERT INTO cards_fts (card_id, search_text)
        SELECT c.id,
               COALESCE(c.id, '') || ' ' ||
               COALESCE(c.name, '') || ' ' ||
               COALESCE(c.effect, '') || ' ' ||
               COALESCE(c.trigger_text, '') || ' ' ||
               COALESCE((SELECT GROUP_CONCAT(t.name || ' ' || t.effect || ' ' || t.trigger_text || ' ' || t.types_json, ' ')
                         FROM card_translations t
                         WHERE t.card_id = c.id), '') || ' ' ||
               COALESCE((SELECT GROUP_CONCAT(ct.type, ' ')
                         FROM card_types ct
                         WHERE ct.card_id = c.id), '') || ' ' ||
               COALESCE((SELECT GROUP_CONCAT(cc.color, ' ')
                         FROM card_colors cc
                         WHERE cc.card_id = c.id), '')
        FROM cards c
    """)
    conn.commit()


def update_pack_sort_orders(conn: sqlite3.Connection):
    """Set packs.sort_order from the final pack_sort_order.txt (read once)."""
    pack_order = load_pack_sort_order()
    labels = [row[0] for row in conn.execute("SELECT DISTINCT label FROM packs")]
    conn.executemany(
        "UPDATE packs SET sort_order = ? WHERE label = ?",
        [(compute_pack_sort_order(label, pack_order), label) for label in labels],
    )
    conn.commit()


def update_card_sort_orders(conn: sqlite3.Connection):
    """Sync cards.sort_order from the best (lowest) pack sort_order for each card."""
    conn.execute("""
        UPDATE cards
        SET sort_order = (
            SELECT COALESCE(MIN(p.sort_order), 999)
            FROM card_packs cp
            JOIN packs p ON cp.pack_id = p.id AND cp.language = p.language
            WHERE cp.card_id = cards.id
        )
    """)
    conn.commit()

    # Report how many cards got non-default sort orders
    cur = conn.execute("SELECT COUNT(*) FROM cards WHERE sort_order != 999")
    count = cur.fetchone()[0]
    print(f"  Updated sort_order for {count} cards")


def main():
    parser = argparse.ArgumentParser(
        description="Seed OPTCG database from local Punk Records data"
    )
    parser.add_argument(
        "--languages",
        nargs="+",
        default=DEFAULT_LANGUAGES,
        choices=[
            "english",
            "english-asia",
            "japanese",
            "chinese-hongkong",
            "chinese-taiwan",
            "thai",
            "french",
        ],
        help="Languages to import (english-asia should be first for primary data)",
    )
    parser.add_argument("--db", default=DEFAULT_DB, help="SQLite database path")
    parser.add_argument(
        "--clean", action="store_true", help="Delete existing database before seeding"
    )
    args = parser.parse_args()

    if not VENDOR.exists():
        print(f"Error: {VENDOR} not found. Clone the repo first:")
        print(f"  git clone https://github.com/buhbbl/punk-records.git {VENDOR}")
        return

    print(f"Creating database: {args.db}")
    conn = create_database(args.db, clean=args.clean)

    print("\nBuilding block_number mapping from source data...")
    block_map = build_block_number_map(args.languages)

    total_unique = 0
    for i, language in enumerate(args.languages):
        is_primary = i == 0

        # Track which base_ids exist before each pass (for english-asia gap-fill logic)
        if is_primary:
            existing_ids: set[str] | None = None
        else:
            existing_ids = set(
                row[0] for row in conn.execute("SELECT id FROM cards").fetchall()
            )

        print(
            f"\nProcessing {language}...{' (primary)' if is_primary else ' (secondary)'}"
        )
        packs = seed_packs(conn, language)
        total, unique = seed_cards(
            conn, language, packs, block_map, is_primary, existing_ids
        )
        total_unique += unique
        print(f"  Total cards for {language}: {total} ({unique} new unique)")

    print("\nFilling in English text for Japanese-only rows...")
    add_english_text(conn)
    rebuild_fts_index(conn)

    print("\nUpdating card sort orders...")
    update_pack_sort_orders(conn)
    update_card_sort_orders(conn)

    # Print summary
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM packs")
    pack_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM cards")
    card_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(DISTINCT base_id) FROM cards")
    unique_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM card_packs")
    pack_memberships = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM card_images")
    image_count = cur.fetchone()[0]

    print(
        f"\n✓ Database seeded: {pack_count} packs, {unique_count} unique cards ({card_count} total rows)"
    )
    print(f"  Pack memberships: {pack_memberships}")
    print(f"  Image variants: {image_count}")

    conn.close()


if __name__ == "__main__":
    main()
