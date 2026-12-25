"""Unit tests for custom_components/dynamic_map/storage.py.

storage.py is HA-free by design; we load it directly by path so importing it
does not trigger the integration's __init__.py (which needs Home Assistant).
Run with: python -m pytest tests/
"""
import importlib.util
import json
import os

import pytest

STORAGE_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "custom_components", "dynamic_map", "storage.py",
)
spec = importlib.util.spec_from_file_location("dynamic_map_storage", STORAGE_PATH)
storage = importlib.util.module_from_spec(spec)
spec.loader.exec_module(storage)


def save_json(path, content):
    storage.write_bytes_atomic(str(path), storage.file_bytes(content), keep_previous=True)


class TestIsAllowedDataFilename:
    @pytest.mark.parametrize("name", [
        "rooms_floor1.json",
        "shortcuts_floor2.json",
        "config_floor10.json",
        "outside.json",
    ])
    def test_accepts_managed_files(self, name):
        assert storage.is_allowed_data_filename(name)

    @pytest.mark.parametrize("name", [
        None,
        "",
        "../rooms_floor1.json",
        "rooms_floor1.json.bak",
        "secrets.yaml",
        "rooms_floor.json",          # missing number
        "bg_floor1.jpg",             # wrong extension
        "bg_floor3.png",             # floors are drawn: pictures are never written
        "evil.png",
        "rooms_floor1.png",          # wrong pairing
        "shortcuts_floor2.json/",
        "a/rooms_floor1.json",
        "outside.json.bak",
        "outside_floor1.json",
    ])
    def test_rejects_everything_else(self, name):
        assert not storage.is_allowed_data_filename(name)


class TestFloorFilenames:
    def test_lists_all_four_files(self):
        names = storage.floor_filenames(7)
        assert names == [
            "rooms_floor7.json",
            "shortcuts_floor7.json",
            "config_floor7.json",
            "bg_floor7.png",
        ]


class TestDiscoverFloors:
    def test_missing_dir_returns_empty(self, tmp_path):
        assert storage.discover_floors(str(tmp_path / "nope")) == []

    def test_discovers_sorted_floor_numbers(self, tmp_path):
        for name in ["rooms_floor2.json", "bg_floor1.png", "shortcuts_floor2.json",
                     "config_floor10.json", "floor1.dxf", "notes.txt"]:
            (tmp_path / name).touch()
        assert storage.discover_floors(str(tmp_path)) == [1, 2, 10]

    def test_ignores_unrelated_files(self, tmp_path):
        (tmp_path / "floor3.svg").touch()
        (tmp_path / "background_floor4.png").touch()
        assert storage.discover_floors(str(tmp_path)) == []


class TestListIcons:
    def test_missing_icons_dir(self, tmp_path):
        assert storage.list_icons(str(tmp_path), "/dynamic_map_data") == []

    def test_lists_supported_extensions_as_urls(self, tmp_path):
        icons = tmp_path / "icons"
        icons.mkdir()
        for name in ["lamp.png", "tv.svg", "vac.webp", "notes.txt"]:
            (icons / name).touch()
        result = storage.list_icons(str(tmp_path), "/dynamic_map_data")
        assert result == [
            "/dynamic_map_data/icons/lamp.png",
            "/dynamic_map_data/icons/tv.svg",
            "/dynamic_map_data/icons/vac.webp",
        ]


class TestValidateSaveContent:
    def test_rooms_and_shortcuts_must_be_lists_of_objects(self):
        assert storage.validate_save_content("rooms_floor1.json", [{"id": "r1"}])
        assert storage.validate_save_content("shortcuts_floor1.json", [])
        assert not storage.validate_save_content("rooms_floor1.json", {"id": "r1"})
        assert not storage.validate_save_content("rooms_floor1.json", ["not-a-dict"])
        assert not storage.validate_save_content("shortcuts_floor1.json", "[]")

    def test_config_must_be_object(self):
        assert storage.validate_save_content("config_floor1.json", {"rotation_mode": "auto"})
        assert not storage.validate_save_content("config_floor1.json", [])

    def test_unknown_prefix_rejected(self):
        assert not storage.validate_save_content("bg_floor1.png", {})

    def test_outside_must_be_list_of_objects(self):
        assert storage.validate_save_content("outside.json", [{"entity_id": "sensor.x"}])
        assert storage.validate_save_content("outside.json", [])
        assert not storage.validate_save_content("outside.json", {"entity_id": "sensor.x"})
        assert not storage.validate_save_content("outside.json", ["sensor.x"])


def test_floor_names_reads_config_names(tmp_path):
    (tmp_path / "rooms_floor1.json").write_text("[]")
    (tmp_path / "rooms_floor2.json").write_text("[]")
    (tmp_path / "config_floor2.json").write_text('{"name": " Upstairs "}')
    (tmp_path / "config_floor1.json").write_text("not json")
    assert storage.floor_names(str(tmp_path)) == {2: "Upstairs"}


def test_quick_actions_file_is_managed():
    assert storage.is_allowed_data_filename("quick_actions.json")
    assert storage.validate_save_content("quick_actions.json", [{"name": "x"}])
    assert not storage.validate_save_content("quick_actions.json", {"name": "x"})


class TestEnsureGlobalLists:
    def test_creates_the_optional_lists_empty(self, tmp_path):
        created = storage.ensure_global_lists(str(tmp_path))
        assert sorted(created) == ["outside.json", "quick_actions.json"]
        for name in created:
            assert json.loads((tmp_path / name).read_text()) == []

    def test_leaves_existing_files_untouched(self, tmp_path):
        kept = tmp_path / "quick_actions.json"
        kept.write_text('[{"name": "Movie"}]')
        created = storage.ensure_global_lists(str(tmp_path))
        assert created == ["outside.json"]
        assert json.loads(kept.read_text()) == [{"name": "Movie"}]

    def test_a_missing_directory_is_not_an_error(self, tmp_path):
        assert storage.ensure_global_lists(str(tmp_path / "nope")) == []


class TestWriteJsonAtomic:
    def test_writes_and_keeps_previous_as_bak(self, tmp_path):
        path = tmp_path / "config_floor1.json"
        save_json(path, {"v": 1})
        assert not (tmp_path / "config_floor1.json.bak").exists()
        save_json(path, {"v": 2})
        assert json.loads(path.read_text()) == {"v": 2}
        assert json.loads((tmp_path / "config_floor1.json.bak").read_text()) == {"v": 1}

    def test_failed_write_leaves_previous_file_intact(self, tmp_path):
        path = tmp_path / "config_floor1.json"
        path.write_text('{"walls": [1, 2, 3]}')
        with pytest.raises(TypeError):
            save_json(path, {"bad": object()})
        assert json.loads(path.read_text()) == {"walls": [1, 2, 3]}
        assert sorted(p.name for p in tmp_path.iterdir()) == ["config_floor1.json"]

    def test_bak_and_tmp_names_are_not_floors(self, tmp_path):
        (tmp_path / "config_floor3.json.bak").write_text("{}")
        (tmp_path / "config_floor4.json.tmp").write_text("{}")
        (tmp_path / "config_floor5.json.k3j2_x.tmp").write_text("{}")
        assert storage.discover_floors(str(tmp_path)) == []


@pytest.mark.parametrize("bad", ["../x", "1/../2", "", None, "1a"])
def test_floor_filenames_rejects_non_numeric(bad):
    assert storage.floor_filenames(bad) == []


def test_concurrent_writers_of_one_path_each_finish_whole(tmp_path, monkeypatch):
    """Two saves of one file at once (#1739): no shared temp, valid JSON, a sane .bak."""
    import threading
    path = tmp_path / "shortcuts_floor2.json"
    path.write_text('[{"id": "old"}]')
    big = [{"id": f"s{i}", "name": "x" * 200} for i in range(200)]
    small = [{"id": "tiny"}]
    real_dump = json.dump
    started = threading.Event()

    def slow_dump(obj, fh, **kw):
        # Writer 1 parks mid-write until writer 2 has had its chance to run.
        if obj is big:
            started.set()
            fh.write("[")
            threading.Event().wait(0.2)
            fh.seek(0)
        real_dump(obj, fh, **kw)

    monkeypatch.setattr(storage.json, "dump", slow_dump)
    errors = []

    def run(content):
        try:
            save_json(path, content)
        except Exception as err:   # noqa: BLE001 - the test reports any failure
            errors.append(err)

    t1 = threading.Thread(target=run, args=(big,))
    t1.start()
    started.wait(2)
    t2 = threading.Thread(target=run, args=(small,))
    t2.start()
    t1.join(5)
    t2.join(5)
    assert errors == []
    assert json.loads(path.read_text()) == small          # the later save wins, whole
    assert json.loads((tmp_path / "shortcuts_floor2.json.bak").read_text()) == big
    assert sorted(p.name for p in tmp_path.iterdir()) == ["shortcuts_floor2.json", "shortcuts_floor2.json.bak"]


def test_saved_file_is_world_readable(tmp_path):
    path = tmp_path / "config_floor1.json"
    save_json(path, {"v": 1})
    assert oct(path.stat().st_mode & 0o777) == "0o644"


class TestResolveDataFile:
    """The authenticated data view serves only files inside the data dir (#1646)."""

    @pytest.fixture
    def data_dir(self, tmp_path):
        (tmp_path / "icons").mkdir()
        (tmp_path / "icons" / "lamp.svg").write_text("<svg/>")
        (tmp_path / "rooms_floor1.json").write_text("[]")
        (tmp_path / ".hidden").write_text("x")
        (tmp_path.parent / "secrets.yaml").write_text("k: v")
        (tmp_path / "escape.json").symlink_to(tmp_path.parent / "secrets.yaml")
        return tmp_path

    @pytest.mark.parametrize("rel", ["rooms_floor1.json", "icons/lamp.svg"])
    def test_serves_files_in_the_dir(self, data_dir, rel):
        assert storage.resolve_data_file(str(data_dir), rel) == os.path.realpath(data_dir / rel)

    @pytest.mark.parametrize("rel", [
        None, "", "/etc/passwd", "../secrets.yaml", "icons/../../secrets.yaml",
        "icons/./lamp.svg", ".hidden", "icons//lamp.svg", "icons\\lamp.svg",
        "escape.json", "icons", "missing.json",
    ])
    def test_refuses_anything_else(self, data_dir, rel):
        assert storage.resolve_data_file(str(data_dir), rel) is None
