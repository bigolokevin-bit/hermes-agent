"""Profile creation seeds its own ``API_SERVER_KEY``; roster reads heal a profile that lacks one.

The gateway's api_server resolves ``API_SERVER_KEY`` from the REQUEST profile's secret scope
(``gateway/platforms/api_server.py::_expected_api_key``), so a named profile with no key of its own
answers 401 on ``/p/<name>/v1/*``. Before this, that meant a human copying the root's key into
``~/.hermes/profiles/<name>/.env``. Rules pinned here: a new profile gets an independent key; an
existing usable value is never overwritten; repeated creates never mint a second value; the value
never appears in a receipt, a response body or a log line.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

import pytest

import hermes_constants
from agent.secret_scope import load_env_file
from hermes_cli import profiles
from hermes_cli.profile_provision import (
    API_SERVER_KEY_MIN_LENGTH, ProfileCreateRequest, ensure_profile_api_key, provision_profile,
)

KEY = "API_SERVER_KEY"


@pytest.fixture()
def home(tmp_path, monkeypatch):
    """Throwaway HERMES_HOME whose default profile can serve as the clone source."""
    root = tmp_path / ".hermes"
    root.mkdir()
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setenv("HERMES_HOME", str(root))
    monkeypatch.setattr(hermes_constants, "_default_hermes_root_memo", None)
    (root / "config.yaml").write_text("model:\n  default: m\n  provider: openrouter\n")
    (root / ".env").write_text("OPENROUTER_API_KEY=<redacted>\n")
    (root / "SOUL.md").write_text("Be helpful.", encoding="utf-8")
    monkeypatch.setattr(profiles, "seed_profile_skills", lambda path, quiet=True: {"copied": []})
    monkeypatch.setattr(profiles, "check_alias_collision", lambda name: None)
    monkeypatch.setattr(profiles, "create_wrapper_script", lambda name: Path("/wrapper") / name)
    return root


def _key(profile_dir: Path) -> str:
    return load_env_file(profile_dir / ".env").get(KEY) or ""


def test_new_profile_gets_its_own_key_in_the_root_key_shape(home):
    result = provision_profile(ProfileCreateRequest(name="emp1"))

    key = _key(result.path)
    assert result.api_key_seeded is True
    assert len(key) == 36, "same shape as the root profile's 36-char URL-safe token"
    assert all(ch.isalnum() or ch in "-_" for ch in key)
    assert len(key) >= API_SERVER_KEY_MIN_LENGTH


def test_each_profile_gets_a_different_key(home):
    a = provision_profile(ProfileCreateRequest(name="emp1", no_skills=True)).path
    b = provision_profile(ProfileCreateRequest(name="emp2", no_skills=True)).path
    assert _key(a) and _key(b) and _key(a) != _key(b)


def test_existing_usable_key_is_never_overwritten(home):
    d = home / "profiles" / "emp3"
    d.mkdir(parents=True)
    (d / "config.yaml").write_text("{}\n")
    (d / ".env").write_text(f"{KEY}={'u' * 36}\nOTHER=1\n")

    assert ensure_profile_api_key(d) is False
    assert _key(d) == "u" * 36
    assert "OTHER=1" in (d / ".env").read_text()


def test_an_empty_assignment_is_repaired_without_touching_other_keys(home):
    d = home / "profiles" / "emp4"
    d.mkdir(parents=True)
    (d / ".env").write_text(f"OTHER=1\n{KEY}=\n")

    assert ensure_profile_api_key(d) is True
    text = (d / ".env").read_text()
    assert text.count(f"{KEY}=") == 1
    assert "OTHER=1" in text
    assert len(_key(d)) == 36


def test_a_symlinked_env_is_left_alone(home):
    """Writing through a symlink would rewrite the source profile's secrets."""
    source = home / "elsewhere.env"
    source.write_text("OTHER=1\n")
    d = home / "profiles" / "emp5"
    d.mkdir(parents=True)
    (d / ".env").symlink_to(source)

    assert ensure_profile_api_key(d) is False
    assert (d / ".env").is_symlink()
    assert KEY not in source.read_text()


def test_repeated_create_never_mints_a_second_key(home):
    first = provision_profile(ProfileCreateRequest(name="emp6", no_skills=True)).path
    before = _key(first)

    with pytest.raises(FileExistsError):
        provision_profile(ProfileCreateRequest(name="emp6", no_skills=True))

    assert _key(first) == before


def test_no_log_line_carries_the_key(home, caplog):
    with caplog.at_level(logging.DEBUG):
        result = provision_profile(ProfileCreateRequest(name="emp7", no_skills=True))

    key = _key(result.path)
    assert key
    assert key not in caplog.text


# --- the read/serve side: the roster read heals a keyless existing profile ---------------------


@pytest.fixture()
def client(home):
    pytest.importorskip("fastapi")
    from fastapi.testclient import TestClient
    from hermes_cli import web_server

    with TestClient(web_server.app, raise_server_exceptions=False) as c:
        c.headers["Authorization"] = f"Bearer {web_server._SESSION_TOKEN}"
        yield c


@pytest.fixture(autouse=True)
def _fresh_heal_marker():
    """``_API_KEY_HEALED`` is process-global; every test starts with no profile remembered."""
    from hermes_cli.web_routers import profiles as router

    router._API_KEY_HEALED.clear()
    yield
    router._API_KEY_HEALED.clear()


def _keyless_profile(home: Path, name: str) -> Path:
    d = home / "profiles" / name
    d.mkdir(parents=True)
    (d / "config.yaml").write_text("{}\n")  # identity marker: a bare dir is not a served profile
    return d


def test_roster_read_heals_a_profile_without_a_key(client, home):
    d = _keyless_profile(home, "heal1")

    response = client.get("/api/profiles")

    assert response.status_code == 200
    key = _key(d)
    assert key and len(key) == 36
    assert key not in response.text, "the roster payload must never carry the secret"
    assert "heal1" in response.text
    # The default profile's own key IS the root's; the read path never touches ~/.hermes/.env.
    assert KEY not in (home / ".env").read_text()


def test_roster_read_is_idempotent_for_the_healed_key(client, home):
    d = _keyless_profile(home, "heal2")

    assert client.get("/api/profiles").status_code == 200
    first = _key(d)
    assert client.get("/api/profiles").status_code == 200

    assert _key(d) == first


def test_roster_read_leaves_a_user_configured_key_alone(client, home):
    d = _keyless_profile(home, "heal3")
    (d / ".env").write_text(f"{KEY}={'mine' * 9}\n")

    assert client.get("/api/profiles").status_code == 200

    assert _key(d) == "mine" * 9


def test_create_response_reports_the_entry_but_never_the_key(client, home):
    response = client.post("/api/profiles", json={"name": "emp8"})

    assert response.status_code == 200
    body = response.json()
    assert body["api_entry"] == "independent"
    key = _key(home / "profiles" / "emp8")
    assert key
    assert key not in json.dumps(body)
    assert key not in response.text


def test_roster_read_heals_a_profile_whose_env_holds_only_channel_keys(client, home):
    """The real defect shape: a console-created profile has FEISHU_* in .env and no API key."""
    d = _keyless_profile(home, "heal-feishu")
    (d / ".env").write_text("FEISHU_APP_ID=cli_abc\nFEISHU_APP_SECRET=shhh\n")

    assert client.get("/api/profiles").status_code == 200

    text = (d / ".env").read_text()
    assert "FEISHU_APP_ID=cli_abc" in text and "FEISHU_APP_SECRET=shhh" in text
    key = _key(d)
    assert key and len(key) >= 32


# --- the path a roster hands over: resolved, not taken literally -------------------------------


@pytest.fixture()
def relative_home(tmp_path, monkeypatch):
    """HOME and cwd differ, so ``HERMES_HOME='.hermes'`` stays a RELATIVE root (the live shape)."""
    os_home = tmp_path / "home"
    os_home.mkdir()
    work = tmp_path / "work"
    work.mkdir()
    monkeypatch.setattr(Path, "home", lambda: os_home)
    monkeypatch.chdir(work)
    monkeypatch.setenv("HERMES_HOME", ".hermes")
    monkeypatch.setattr(hermes_constants, "_default_hermes_root_memo", None)
    root = work / ".hermes"
    root.mkdir()
    (root / "config.yaml").write_text("model:\n  default: m\n  provider: openrouter\n")
    (root / ".env").write_text("OPENROUTER_API_KEY=sk-or-test\n")
    monkeypatch.setattr(profiles, "seed_profile_skills", lambda path, quiet=True: {"copied": []})
    monkeypatch.setattr(profiles, "check_alias_collision", lambda name: None)
    monkeypatch.setattr(profiles, "create_wrapper_script", lambda name: Path("/wrapper") / name)
    return root


def test_create_under_a_relative_profile_root_still_writes_the_key(relative_home):
    result = provision_profile(ProfileCreateRequest(name="rel1", no_skills=True))

    assert not result.path.is_absolute(), "the regression premise: the root really is spelled relatively"
    assert result.api_key_seeded is True
    assert len(_key(result.path)) >= 32


def test_roster_read_heals_under_a_relative_profile_root(relative_home):
    from hermes_cli.web_routers.profiles import _heal_profile_api_keys

    d = relative_home / "profiles" / "rel2"
    d.mkdir(parents=True)
    (d / "config.yaml").write_text("{}\n")

    _heal_profile_api_keys(profiles.list_profiles(lazy_skill_count=True))

    assert len(_key(d)) >= 32


def test_resolve_profile_home_absolutizes_what_the_roster_hands_over(home, monkeypatch):
    """The entry points must never hand a relative/``~`` spelling to ``open()``/``is_dir()``."""
    from hermes_cli.profile_provision import resolve_profile_home

    monkeypatch.chdir(home.parent)
    resolved = resolve_profile_home(Path(".hermes") / "profiles" / "emp-rel")
    assert resolved.is_absolute()
    assert resolved == home / "profiles" / "emp-rel"


# --- a failed write stays retryable -------------------------------------------------------------


def test_a_failed_heal_write_is_retried_on_the_next_roster_read(home, monkeypatch):
    from hermes_cli.web_routers.profiles import _heal_profile_api_keys
    import hermes_cli.profile_provision as provision

    d = _keyless_profile(home, "heal-retry")
    real = provision.ensure_profile_api_key
    seen: list[Path] = []

    def flaky(path):
        seen.append(Path(path))
        if len(seen) == 1:
            return False  # a write that did not take, without raising
        return real(path)

    monkeypatch.setattr(provision, "ensure_profile_api_key", flaky)

    def roster():
        return [i for i in profiles.list_profiles(lazy_skill_count=True) if i.name == "heal-retry"]

    _heal_profile_api_keys(roster())
    assert not _key(d), "first attempt reported no write"
    _heal_profile_api_keys(roster())

    assert len(seen) == 2, "the one-shot marker must not swallow a failed attempt"
    assert len(_key(d)) >= 32


def test_create_receipt_says_missing_when_no_key_landed(client, home, monkeypatch):
    import hermes_cli.profile_provision as provision

    monkeypatch.setattr(provision, "ensure_profile_api_key", lambda path: False)

    response = client.post("/api/profiles", json={"name": "emp10"})

    assert response.status_code == 200
    body = response.json()
    assert body["api_entry"] == "missing"
    assert any("API entry key" in warning for warning in body["warnings"])
    assert KEY + "=" not in json.dumps(body), "no .env assignment may be echoed"

