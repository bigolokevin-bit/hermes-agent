"""``reconnect_platform``: one profile, one platform, and never a fabricated success.

The orchestration is the deliverable here, so these tests drive it with a stub runner that records
the ORDER of the teardown/rebuild steps (the old adapter has to be down before the replacement
connects — two adapters cannot hold one bot token) and the outcome branches the dashboard depends on:
a preflight refusal must leave the live adapter alone, a failed rebuild must say "no connection now"
instead of "ok", and re-entering must be safe.
"""

from __future__ import annotations

import asyncio
import contextlib
from types import SimpleNamespace

import pytest

from gateway.config import Platform
from gateway import run_platform_reconnect as reconnect_mod

pytestmark = pytest.mark.asyncio


class _FakeAdapter:
    def __init__(self, name: str, *, connect_ok: bool = True, fatal_message: str = ""):
        self.name = name
        self.connect_ok = connect_ok
        self.fatal_error_message = fatal_message
        self.send_path_degraded = False
        self.disposed = False

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<_FakeAdapter {self.name}>"


class _StubRunner:
    def __init__(self, *, home, profile: str = "worker", platform_config=None, has_credential: bool = True):
        self._running = True
        self._draining = False
        self._primary_profile_name = "default"
        self._profile_adapters = {} if profile == "default" else {profile: {}}
        self._profile_failed_platforms = {}
        self.adapters = {}
        self._failed_platforms = {}
        self.delivery_router = SimpleNamespace(adapters={})
        self.calls: list[str] = []
        self._home = home
        self._profile = profile
        self.rebuild_result = None  # (adapter, success) the "gateway" produces
        self._platform_config = platform_config or SimpleNamespace(enabled=True)
        self._has_credential = has_credential
        self.retries: list[tuple] = []
        self.queued: list[str] = []

    # ── seams the module calls ────────────────────────────────────────────────
    def _routed_profile_home(self, profile_name):
        return self._home

    def _adapter_disconnect_timeout_secs(self):
        return 1.0

    def _adapter_claims(self, platform, adapter):
        return ("credential", getattr(adapter, "name", "")), None

    def _hold_secondary_claims(self, profile_name, platform, owner, claims):
        self.calls.append(f"hold:{getattr(owner, 'name', owner)}")

    def _release_secondary_claims(self, profile_name, platform, owner):
        self.calls.append(f"release:{getattr(owner, 'name', owner)}")

    async def _bounded_adapter_teardown(self, adapter, platform, *, profile=None):
        self.calls.append(f"teardown:{adapter.name}")
        adapter.disposed = True

    async def _secondary_reconnect_attempt(self, profile_name, platform, predecessor=None):
        self.calls.append(f"rebuild:{getattr(predecessor, 'name', None)}")
        return self.rebuild_result

    async def _safe_adapter_disconnect(self, adapter, platform):
        self.calls.append(f"dispose:{adapter.name}")
        adapter.disposed = True

    def _sync_voice_mode_state_to_adapter(self, adapter):
        self.calls.append(f"voice:{adapter.name}")

    def _schedule_secondary_profile_reconnect(self, profile_name, platform, adapter=None):
        self.retries.append((profile_name, platform, adapter))

    async def _redeliver_failed_obligations_for_platform(self, platform, *, profile=None):
        self.calls.append(f"redeliver:{profile}:{platform.value}")

    def _schedule_planned_restart_replay(self):
        self.calls.append("replay")

    def _reconnect_queue_entry(self, platform, adapter, platform_config, *, attempts, delay, queued=True):
        return {"platform": platform, "adapter": adapter, "attempts": attempts, "delay": delay}

    def _ensure_reconnect_watcher_running(self):
        self.calls.append("watcher")

    async def _create_adapter_off_loop_deps(self, platform, config):
        self.calls.append("create")
        return self.rebuild_result[0] if self.rebuild_result else None

    def _wire_adapter_handlers(self, adapter):
        self.calls.append(f"wire:{adapter.name}")

    async def _connect_adapter_with_timeout(self, adapter, platform, *, is_reconnect=False, initial=False):
        self.calls.append(f"connect:{adapter.name}")
        return adapter.connect_ok

    def _publish_primary_adapter(self, platform, adapter):
        self.calls.append(f"publish:{adapter.name}")
        self.adapters[platform] = adapter

    def _update_platform_runtime_status(self, *args, **kwargs):
        self.calls.append(f"status:{args[0]}:{kwargs.get('platform_state')}")


@pytest.fixture
def wiring(monkeypatch, tmp_path):
    """Fresh-config plumbing the module imports at call time (no real files, no network)."""
    import gateway.config as gateway_config
    import gateway.run as gateway_run

    state = {"platform_config": SimpleNamespace(enabled=True), "has_credential": True}

    monkeypatch.setattr(
        gateway_config, "load_gateway_config",
        lambda: SimpleNamespace(platforms={Platform.FEISHU: state["platform_config"]}))
    monkeypatch.setattr(
        gateway_run, "_platform_has_bot_credential",
        lambda platform, config: state["has_credential"])
    monkeypatch.setattr(gateway_run, "_profile_runtime_scope", lambda *a, **k: contextlib.nullcontext())
    monkeypatch.setattr(gateway_run, "_load_gateway_config", lambda *a, **k: {})
    from hermes_cli import env_loader
    monkeypatch.setattr(env_loader, "hydrate_profile_secret_sources", lambda home: None)
    import hermes_constants
    monkeypatch.setattr(hermes_constants, "get_process_hermes_home", lambda: tmp_path)
    return state


def _secondary(monkeypatch, tmp_path, *, platform_config, has_credential):
    runner = _StubRunner(home=tmp_path, profile="worker",
                         platform_config=platform_config, has_credential=has_credential)
    return runner


async def test_rebuild_stops_the_old_adapter_before_connecting_the_replacement(wiring, tmp_path):
    old = _FakeAdapter("old")
    new = _FakeAdapter("new")
    runner = _secondary(monkeypatch=None, tmp_path=tmp_path, platform_config=None, has_credential=True)
    runner._profile_adapters["worker"] = {Platform.FEISHU: old}
    runner.rebuild_result = (new, True)

    result = await reconnect_mod.reconnect_platform(runner, "worker", "feishu")

    assert result == {
        "ok": True, "state": "connected",
        "message": "feishu reconnected with the saved credentials.",
    }
    # The token can only be held once: teardown strictly precedes the rebuild/connect.
    assert runner.calls.index("teardown:old") < runner.calls.index("rebuild:old")
    assert old.disposed is True
    assert runner._profile_adapters["worker"][Platform.FEISHU] is new


async def test_missing_credential_leaves_the_live_adapter_untouched(wiring, tmp_path):
    wiring["has_credential"] = False
    old = _FakeAdapter("old")
    runner = _secondary(monkeypatch=None, tmp_path=tmp_path, platform_config=None, has_credential=False)
    runner._profile_adapters["worker"] = {Platform.FEISHU: old}

    result = await reconnect_mod.reconnect_platform(runner, "worker", "feishu")

    assert result["ok"] is False
    assert result["state"] == "no_credentials"
    assert old.disposed is False  # a failed preflight never costs the live connection
    assert runner._profile_adapters["worker"][Platform.FEISHU] is old
    assert "teardown:old" not in runner.calls


async def test_disabled_platform_leaves_the_live_adapter_untouched(wiring, tmp_path):
    wiring["platform_config"] = SimpleNamespace(enabled=False)
    old = _FakeAdapter("old")
    runner = _secondary(monkeypatch=None, tmp_path=tmp_path, platform_config=None, has_credential=True)
    runner._profile_adapters["worker"] = {Platform.FEISHU: old}

    result = await reconnect_mod.reconnect_platform(runner, "worker", "feishu")

    assert result["state"] == "disabled"
    assert old.disposed is False
    assert runner._profile_adapters["worker"][Platform.FEISHU] is old


async def test_failed_rebuild_reports_no_connection_and_queues_a_retry(wiring, tmp_path, monkeypatch):
    old = _FakeAdapter("old")
    candidate = _FakeAdapter("candidate", connect_ok=False, fatal_message="401 invalid app secret")
    runner = _secondary(monkeypatch=None, tmp_path=tmp_path, platform_config=None, has_credential=True)
    runner._profile_adapters["worker"] = {Platform.FEISHU: old}
    runner.rebuild_result = (candidate, False)

    result = await reconnect_mod.reconnect_platform(runner, "worker", "feishu")

    assert result["ok"] is False
    assert result["state"] == "failed"
    # Truthful, not "still connected": the old adapter IS gone and the message says so.
    assert "not connected" in result["message"]
    assert "401 invalid app secret" in result["message"]
    assert Platform.FEISHU not in runner._profile_adapters["worker"]
    assert candidate.disposed is True
    assert runner.retries == [("worker", Platform.FEISHU, old)]


async def test_give_up_rebuild_does_not_claim_success(wiring, tmp_path):
    old = _FakeAdapter("old")
    runner = _secondary(monkeypatch=None, tmp_path=tmp_path, platform_config=None, has_credential=True)
    runner._profile_adapters["worker"] = {Platform.FEISHU: old}
    runner.rebuild_result = (None, None)  # refused: duplicate claim / adapter unavailable

    result = await reconnect_mod.reconnect_platform(runner, "worker", "feishu")

    assert result["ok"] is False
    assert result["state"] == "failed"
    assert Platform.FEISHU not in runner._profile_adapters["worker"]


async def test_re_entry_is_safe_and_replaces_the_adapter_again(wiring, tmp_path):
    first = _FakeAdapter("first")
    second = _FakeAdapter("second")
    runner = _secondary(monkeypatch=None, tmp_path=tmp_path, platform_config=None, has_credential=True)
    runner._profile_adapters["worker"] = {Platform.FEISHU: _FakeAdapter("original")}
    runner.rebuild_result = (first, True)
    assert (await reconnect_mod.reconnect_platform(runner, "worker", "feishu"))["ok"] is True

    runner.rebuild_result = (second, True)
    assert (await reconnect_mod.reconnect_platform(runner, "worker", "feishu"))["ok"] is True

    assert runner._profile_adapters["worker"][Platform.FEISHU] is second
    assert first.disposed is True


async def test_a_queued_reconnect_for_the_same_platform_is_cancelled_first(wiring, tmp_path):
    async def never():
        await asyncio.sleep(30)

    pending = asyncio.create_task(never())
    new = _FakeAdapter("new")
    runner = _secondary(monkeypatch=None, tmp_path=tmp_path, platform_config=None, has_credential=True)
    runner._profile_adapters["worker"] = {}
    runner._profile_failed_platforms = {"worker": {Platform.FEISHU: pending}}
    runner.rebuild_result = (new, True)

    result = await reconnect_mod.reconnect_platform(runner, "worker", "feishu")

    assert result["ok"] is True
    assert pending.cancelled() or pending.done()
    assert Platform.FEISHU not in (runner._profile_failed_platforms.get("worker") or {})


async def test_primary_rebuild_publishes_only_a_connected_adapter(wiring, tmp_path):
    new = _FakeAdapter("new")
    runner = _StubRunner(home=tmp_path, profile="default")
    runner.adapters[Platform.FEISHU] = _FakeAdapter("old")
    runner.delivery_router.adapters = runner.adapters
    runner.rebuild_result = (new, True)

    result = await reconnect_mod.reconnect_platform(runner, "default", "feishu")

    assert result["ok"] is True
    assert runner.adapters[Platform.FEISHU] is new
    assert "publish:new" in runner.calls
    assert "status:feishu:connected" in runner.calls


async def test_primary_failure_queues_a_retry_and_reports_the_failure(wiring, tmp_path):
    candidate = _FakeAdapter("candidate", connect_ok=False, fatal_message="websocket refused")
    runner = _StubRunner(home=tmp_path, profile="default")
    runner.adapters[Platform.FEISHU] = _FakeAdapter("old")
    runner.delivery_router.adapters = runner.adapters
    runner.rebuild_result = (candidate, False)

    result = await reconnect_mod.reconnect_platform(runner, "default", "feishu")

    assert result["ok"] is False
    assert "websocket refused" in result["message"]
    assert Platform.FEISHU not in runner.adapters
    assert Platform.FEISHU in runner._failed_platforms
    assert "watcher" in runner.calls


async def test_a_stopping_gateway_refuses_without_touching_anything(wiring, tmp_path):
    runner = _StubRunner(home=tmp_path, profile="default")
    runner._running = False

    result = await reconnect_mod.reconnect_platform(runner, "default", "feishu")

    assert result["state"] == "gateway_unavailable"
    assert result["ok"] is False
    assert runner.calls == []
