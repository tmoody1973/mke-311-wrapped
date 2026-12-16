"""Join 311 requests to parcels and neighborhoods; build the `requests` and `permits_new` tables.

Address -> MAI (master address index) -> tax key -> parcel centroid -> neighborhood.
The neighborhood comes from the TRUE centroid; stored x, y are privacy-jittered.
Owner data (MPROP) is never loaded.
"""
import csv
import re
from pathlib import Path
from typing import NamedTuple

import duckdb
import pandas as pd

from pipeline.address import AddressKey, block_label, normalize_address
from pipeline.categories import categorize
from pipeline.geo import assign_neighborhood, privacy_point

_TRANSFER = re.compile(r"(internal|external) transfer", re.IGNORECASE)  # call routings
PERIOD_START = "2026-01-01"


class EnrichReport(NamedTuple):
    total: int
    info_only: int
    internal_transfer: int
    null_address: int  # missing, unparseable, or an intersection
    unlocated: int  # has a parsed address but no parcel match
    matched: int
    match_rate: float  # matched / (matched + unlocated)


def _read(path: Path) -> list[dict]:
    # source files use CR line endings and 311 is not valid UTF-8
    with open(path, encoding="utf-8", errors="replace", newline="") as f:
        return list(csv.DictReader(f))


def _mai_index(rows: list[dict]) -> tuple[dict, dict]:
    """(house, dir, street, sttype) -> taxkey and the same without sttype. Lowest taxkey wins."""
    exact: dict = {}
    loose: dict = {}
    for r in sorted(rows, key=lambda r: r["TAXKEY"].strip().zfill(10)):
        if not r["HSE_NBR"].strip().isdigit() or not r["TAXKEY"].strip():
            continue
        tk = r["TAXKEY"].strip().zfill(10)
        k = (int(r["HSE_NBR"]), r["DIR"].strip().upper(), r["STREET"].strip().upper())
        exact.setdefault(k + (r["STTYPE"].strip().upper() or None,), tk)
        loose.setdefault(k, tk)
    return exact, loose


def _taxkey(key: AddressKey, idx: tuple[dict, dict]) -> str | None:
    exact, loose = idx
    k = (key.house, key.dir, key.street)
    return exact.get(k + (key.sttype,)) or loose.get(k)


def _locate(taxkeys: set[str], hoods, centroids: pd.DataFrame) -> dict[str, tuple]:
    """taxkey -> (x, y, slug) for tax keys with a parcel centroid."""
    c = centroids[centroids["taxkey"].isin(taxkeys)].reset_index(drop=True)
    slugs = assign_neighborhood(c, hoods)
    return {t: (x, y, s) for t, x, y, s in zip(c["taxkey"], c["x"], c["y"], slugs)}


def build_enriched(con: duckdb.DuckDBPyConnection, raw_dir: Path, hoods, centroids: pd.DataFrame,
                   categories) -> EnrichReport:
    raw_dir = Path(raw_dir)
    reqs = _read(raw_dir / "requests_311.csv")
    idx = _mai_index(_read(raw_dir / "mai.csv"))

    keyed = []  # (row, AddressKey | None, taxkey | None)
    for r in reqs:
        key = normalize_address(r["OBJECTDESC"])
        keyed.append((r, key, _taxkey(key, idx) if key else None))
    where = _locate({t for _, _, t in keyed if t}, hoods, centroids)

    out, counts = [], dict(info_only=0, internal_transfer=0, null_address=0, unlocated=0, matched=0)
    for i, (r, key, tk) in enumerate(keyed, start=1):
        cat = categorize(r["TITLE"], categories)
        reason = ("info_only" if r["TITLE"].startswith("INFO ONLY")
                  else "internal_transfer" if _TRANSFER.search(r["TITLE"]) else None)
        x = y = slug = block = taxkey = None
        if reason:
            counts[reason] += 1
        elif key is None:
            counts["null_address"] += 1
        elif tk in where:
            cx, cy, slug = where[tk]
            x, y = privacy_point(cx, cy, str(i))
            taxkey, block = tk, block_label(key)
            counts["matched"] += 1
        else:
            counts["unlocated"] += 1
        date = r["CREATIONDATE"][:10]
        out.append((i, date, int(date[5:7]), r["TITLE"], cat.category, cat.department,
                    reason == "info_only", reason, taxkey, slug, x, y, block))

    df = pd.DataFrame(out, columns=["id", "date", "month", "title", "category", "department",
                                    "info_only", "excluded_reason", "taxkey", "slug", "x", "y", "block"])
    df["date"] = pd.to_datetime(df["date"]).dt.date
    con.execute("create or replace table requests as select * from df")

    end = max(df["date"]).isoformat()
    permits = []
    for r in _read(raw_dir / "permits.csv"):
        d = r["Date Opened"][:10]
        key = normalize_address(r["Address"])
        if "New Construction" not in r["Permit Type"] or not PERIOD_START <= d <= end or key is None:
            continue
        permits.append((key, d))
    ptax = [(_taxkey(k, idx), d) for k, d in permits]
    ploc = _locate({t for t, _ in ptax if t}, hoods, centroids)
    pdf = pd.DataFrame([(ploc[t][2], pd.Timestamp(d).date()) for t, d in ptax if t in ploc and ploc[t][2]],
                       columns=["slug", "date"])
    con.execute("create or replace table permits_new as select * from pdf")

    done = counts["matched"] + counts["unlocated"]
    return EnrichReport(len(reqs), counts["info_only"], counts["internal_transfer"],
                        counts["null_address"], counts["unlocated"], counts["matched"],
                        counts["matched"] / done if done else 0.0)
