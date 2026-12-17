from pipeline.categories import Category
from pipeline.cheese import CATEGORY_FLOOR, CURDS_MIN_OVERINDEX, CURDS_MIN_REQUESTS, assign_cheeses

CITY = {"pothole": 1000, "sanitation": 1000, "lighting": 100, "yard": 1000, "property": 1000, "other": 900}


def _h(slug, per1k=1.0, construction=0, nonres=False, **cc):
    counts = {"pothole": 0, "sanitation": 0, "lighting": 0, "yard": 0, "property": 0, "other": 0} | cc
    return {"slug": slug, "requests": sum(counts.values()), "per1k": None if nonres else per1k,
            "nonResidential": nonres, "categoryCounts": counts, "constructionRequests": construction}


def _cat(title, note=None):
    return Category(title, "other", "D", "D", title, note, note and note + "-es")


def _run(hoods, titles=None, cats=None):
    return assign_cheeses(hoods, CITY, titles or {}, cats or {})


def test_curds_beats_cheddar():
    # a: 10 of 50 requests are construction; the city share is 10/500, so a over-reports it 10x
    assert (CURDS_MIN_REQUESTS, CURDS_MIN_OVERINDEX) == (10, 1.5)
    hoods = [_h("a", per1k=99.0, construction=10, pothole=50)] + [_h(f"r{i}", per1k=float(i), pothole=50) for i in range(9)]
    out = _run(hoods)
    assert (out["a"]["type"], out["a"]["reason"]) == ("fresh_curds", "construction")
    assert "sharp_cheddar" not in {c["type"] for c in out.values()}  # a held the only cheddar slot


def test_curds_needs_over_index_not_just_volume():
    # every hood files 20% construction: a has the most, but no more than its share
    hoods = [_h("a", per1k=1.0, construction=40, pothole=200)] + [_h(f"r{i}", construction=10, pothole=50) for i in range(4)]
    assert "fresh_curds" not in {c["type"] for c in _run(hoods).values()}


def test_curds_needs_ten_requests():
    hoods = [_h("a", per1k=1.0, construction=9, pothole=30)] + [_h(f"r{i}", pothole=500) for i in range(4)]
    assert _run(hoods)["a"]["type"] != "fresh_curds"


def test_cheddar_requires_residential():
    hoods = [_h("park", nonres=True, pothole=500)] + [_h(f"r{i}", per1k=float(i), pothole=50) for i in range(9)]
    out = _run(hoods)
    assert out["park"]["reason"] != "volume"
    assert [s for s, c in out.items() if c["type"] == "sharp_cheddar"] == ["r8"]


def test_overindex_not_raw_top():
    # potholes are the biggest raw category, but lighting is 10x over-represented vs the city mix
    hoods = [_h("a", per1k=1.0, pothole=100, lighting=30), _h("b", per1k=2.0)]
    assert _run(hoods)["a"]["type"] == "smoked_gouda"


def test_category_floor():
    # lighting wins over-index but has only 24 requests -> skipped; potholes (>= floor) win instead
    assert CATEGORY_FLOOR == 25
    hoods = [_h("a", per1k=1.0, pothole=60, lighting=24), _h("b", per1k=2.0)]
    out = _run(hoods)["a"]
    assert (out["type"], out["reason"]) == ("swiss", "overindex")


def test_largest_when_nothing_clears_floor():
    out = _run([_h("a", per1k=1.0, sanitation=10, yard=4), _h("b", per1k=2.0)])["a"]
    assert (out["type"], out["reason"]) == ("limburger", "largest")


def test_zero_requests_is_quiet_colby():
    out = _run([_h("a", per1k=0.0), _h("b", per1k=5.0, pothole=50)])["a"]
    assert (out["type"], out["reason"]) == ("colby", "quiet")


def test_holes_range():
    hoods = [_h(f"r{i}", per1k=float(i), pothole=i * 10) for i in range(10)]
    holes = [c["shape"]["holes"] for c in _run(hoods).values()]
    assert min(holes) == 3 and max(holes) == 60
    assert all(0 <= c["shape"]["rindDarkness"] <= 1 and 0 <= c["shape"]["age"] <= 1 for c in _run(hoods).values())
    assert _run([_h("solo", pothole=5)])["solo"]["shape"]["holes"] == 3


def test_tasting_notes_max_three_with_notes():
    cats = {t: _cat(t, t.lower()) for t in "ABCDE"} | {"F": _cat("F")}  # F has no note
    hood = {t: 20 for t in "ABCDEF"} | {"G": 5}
    other = {t: 100 for t in "ABCDEFG"}
    out = _run([_h("a", per1k=1.0, pothole=125), _h("b", per1k=2.0, pothole=5)],
               titles={"a": hood, "b": other}, cats=cats)
    notes = out["a"]["tastingNotes"]
    assert len(notes) == 3 and all(set(n) == {"en", "es"} for n in notes)
    assert {n["en"] for n in notes} <= set("abcde")
    assert out["a"]["rarity"] == sum(1 for c in out.values() if c["type"] == out["a"]["type"])
