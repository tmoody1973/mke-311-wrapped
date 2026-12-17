from pathlib import Path

import pytest

from pipeline import sources
from pipeline.sources import SOURCES, fetch, osm_pbf

KEYS = {"requests_311", "mai", "mprop", "parcels", "neighborhoods",
        "permits", "blocks", "water", "roads", "osm"}


class FakeResp:
    def __init__(self, status=200, body=b"data", payload=None):
        self.status_code, self._body, self._payload = status, body, payload

    def json(self):
        return self._payload

    def iter_content(self, chunk_size):
        yield self._body

    def raise_for_status(self):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *a):
        pass


def test_all_sources_registered():
    assert set(SOURCES) == KEYS


def test_fetch_skips_existing(tmp_path, monkeypatch):
    (tmp_path / SOURCES["mai"].filename).write_bytes(b"x")

    def boom(*a, **k):
        raise AssertionError("network used")

    monkeypatch.setattr(sources.requests, "get", boom)
    assert fetch("mai", tmp_path) == tmp_path / SOURCES["mai"].filename


def test_fetch_force_redownloads(tmp_path, monkeypatch):
    path = tmp_path / SOURCES["blocks"].filename
    path.write_bytes(b"old")
    monkeypatch.setattr(sources.requests, "get", lambda *a, **k: FakeResp(body=b"new"))
    assert fetch("blocks", tmp_path, force=True) == path
    assert path.read_bytes() == b"new"


def test_failed_download_leaves_no_file(tmp_path, monkeypatch):
    monkeypatch.setattr(sources.requests, "get", lambda *a, **k: FakeResp(status=500))
    with pytest.raises(RuntimeError, match="500"):
        fetch("roads", tmp_path)
    assert list(tmp_path.iterdir()) == []


def test_ckan_url_resolved_at_fetch_time(tmp_path, monkeypatch):
    seen = []

    def fake_get(url, **k):
        seen.append(url)
        if "resource_show" in url:
            return FakeResp(payload={"success": True, "result": {"url": "https://x/real.csv"}})
        return FakeResp(body=b"csv")

    monkeypatch.setattr(sources.requests, "get", fake_get)
    fetch("mai", tmp_path)
    assert seen[-1] == "https://x/real.csv"


def test_osm_pbf_env_override(tmp_path, monkeypatch):
    local = tmp_path / "mke.osm.pbf"
    local.write_bytes(b"pbf")
    monkeypatch.setattr(sources.requests, "get", lambda *a, **k: (_ for _ in ()).throw(AssertionError("network used")))
    monkeypatch.setenv("OSM_PBF", str(local))
    assert osm_pbf(tmp_path / "raw") == local
    monkeypatch.setenv("OSM_PBF", str(tmp_path / "missing.osm.pbf"))
    with pytest.raises(FileNotFoundError):
        osm_pbf(tmp_path / "raw")
