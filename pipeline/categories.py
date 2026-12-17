"""Lookup from 311 request TITLE to cheese category, department and display text."""
import csv
from pathlib import Path
from typing import NamedTuple

CATEGORIES = ("pothole", "sanitation", "lighting", "yard", "property", "other")


class Category(NamedTuple):
    title: str
    category: str
    department: str
    department_es: str
    label_es: str
    note_en: str | None
    note_es: str | None
    label_en: str = ""  # short English name for display; empty falls back to the title


def load_categories(path: Path = Path("data/request_categories.csv")) -> dict[str, Category]:
    with open(path, encoding="utf-8", newline="") as f:
        return {
            r["title"]: Category(
                r["title"], r["category"], r["department"], r["department_es"],
                r["label_es"], r["note_en"] or None, r["note_es"] or None, r["label_en"],
            )
            for r in csv.DictReader(f)
        }


def categorize(title: str, table: dict[str, Category]) -> Category:
    return table.get(title) or Category(title, "other", "Other", "Otro", title, None, None)
