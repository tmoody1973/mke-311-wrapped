import csv
from pathlib import Path

import pytest

from pipeline.categories import CATEGORIES, categorize, load_categories

RAW = Path("data/raw/requests_311.csv")


def test_unknown_title_maps_to_other():
    c = categorize("Totally Unknown Title", {})
    assert (c.category, c.department, c.label_es, c.note_en, c.note_es) == (
        "other", "Other", "Totally Unknown Title", None, None)


def test_known_title():
    c = categorize("Potholes", load_categories())
    assert (c.category, c.note_en, c.note_es) == ("pothole", "pothole", "bache")


def test_csv_categories_valid():
    table = load_categories()
    assert all(c.category in CATEGORIES for c in table.values())
    assert all(c.department and c.department_es and c.label_es for c in table.values())


def test_every_row_has_a_short_english_label():
    table = load_categories()
    bad = [t for t, c in table.items() if not c.label_en.strip() or len(c.label_en) > 28]
    assert bad == []


def test_csv_covers_all_titles():
    if not RAW.exists():
        pytest.skip("311 data not fetched")
    with open(RAW, encoding="utf-8", errors="replace", newline="") as f:
        titles = {r["TITLE"] for r in csv.DictReader(f)}
    assert not titles - set(load_categories())
