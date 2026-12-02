"""Rebuild ONE platform's adapter for ONE profile from the credentials now on disk.

The dashboard's channel editor saves a ``.env`` change and then wants "saved means live". The
periodic reconcile (``reconcile_served_profiles``) deliberately only builds platforms that are not
live yet — a second poller on one bot is worse than a stale credential — so a platform that is
already connected keeps running its OLD adapter until the process restarts. This module is the
narrow, explicit exception: stop that one adapter, build a fresh one from the profile's current
``.env`` and connect it.

Scope: exactly one ``(profile, platform)`` pair. Other profiles and other platforms of the same
profile are never touched, and the reconcile/lifecycle machinery is reused as-is
(``_secondary_reconnect_attempt`` for a served secondary, ``_publish_primary_adapter`` for the
launch profile).

Failure contract: the old adapter is only torn down once the new configuration is known to be
complete (enabled + a bot credential present). A rebuild/connect failure disconnects the candidate
and reports the truth — "no connection now" — while handing the platform to the ordinary reconnect
lane when it can heal. Nothing here ever reports success for a candidate that did not connect.
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
from typing import Any, Optional

from gateway.config import Platform
from gateway.platforms.helpers import hand_over_held_inbound

logger = logging.getLogger("gateway.run")


def _result(ok: bool, state: str, message: str) -> dict[str, Any]:
    return {"ok": ok, "state": state, "message": message}


def _failed(message: str, *, state: str = "failed") -> dict[str, Any]:
    return _result(False, state, message)


async def _fresh_platform_config(platform: Platform, scope):
    """The platform's config as it is on disk NOW, read inside the profile's runtime scope."""
    from gateway.config import load_gateway_config
    from gateway.run import _platform_has_bot_credential

    with scope:
        platform_config = load_gateway_config().platforms.get(platform)
        if platform_config is None or not platform_config.enabled:
            return None, _failed(f"{platform.value} is disabled in this profile's config", state="disabled")
        if not _platform_has_bot_credential(platform, platform_config):
            return None, _failed(
                f"No saved credential for {platform.value} in this profile.", state="no_credentials")
    return platform_config, None


async def _reconnect_secondary(runner, profile_name: str, platform: Platform) -> dict[str, Any]:
    """Rebuild a served secondary profile's adapter (the multiplexer's per-profile map)."""
    from gateway.run import _profile_runtime_scope
    from hermes_cli.env_loader import hydrate_profile_secret_sources

    profile_map = (getattr(runner, "_profile_adapters", None) or {}).get(profile_name)
    if not isinstance(profile_map, dict):
        return _failed(f"Gateway is not serving profile '{profile_name}'.", state="unsupported")
    home = runner._routed_profile_home(profile_name)
    if home is None or not hasattr(home, "joinpath"):
        return _failed(f"Profile '{profile_name}' no longer resolves to a home directory.", state="unsupported")

    # Hydrate external secret sources off-loop: the save may have landed in 1Password/Bitwarden.
    await asyncio.to_thread(hydrate_profile_secret_sources, home)
    scope = _profile_runtime_scope(home, hydrate_secrets=False)
    _platform_config, refusal = await _fresh_platform_config(platform, scope)
    if refusal is not None:
        return refusal

    # Drop a queued reconnect for this platform: it would rebuild concurrently with this attempt.
    pending = (getattr(runner, "_profile_failed_platforms", None) or {}).get(profile_name) or {}
    queued = pending.pop(platform, None)
    if isinstance(queued, asyncio.Task) and not queued.done():
        queued.cancel()
        await asyncio.wait({queued}, timeout=runner._adapter_disconnect_timeout_secs())

    old = profile_map.pop(platform, None)
    if old is not None:
        # Hold the bot/listener across the teardown so another profile cannot claim it meanwhile.
        runner._hold_secondary_claims(profile_name, platform, old, runner._adapter_claims(platform, old))
        try:
            await runner._bounded_adapter_teardown(old, platform, profile=profile_name)
        finally:
            runner._release_secondary_claims(profile_name, platform, old)

    adapter = None
    try:
        adapter, success = await runner._secondary_reconnect_attempt(profile_name, platform, old)
    except Exception as exc:  # health: allow BLE001 -- a rebuild failure is reported, never raised
        logger.warning("Platform reconnect failed for %s (profile: %s): %s", platform.value, profile_name, exc)
        _queue_secondary_retry(runner, profile_name, platform, old)
        return _failed(f"Rebuild of {platform.value} failed: {type(exc).__name__}")

    if adapter is not None and success:
        profile_map[platform] = adapter
        hand_over_held_inbound(old, adapter)
        runner._sync_voice_mode_state_to_adapter(adapter)
        # Same aftercare as the ordinary secondary reconnect lane: deliver what was owed while the
        # platform was down. Best effort — a delivery problem must not turn a live adapter into a
        # reported failure.
        with contextlib.suppress(Exception):
            await runner._redeliver_failed_obligations_for_platform(platform, profile=profile_name)
        with contextlib.suppress(Exception):
            runner._schedule_planned_restart_replay()
        logger.info("Platform reconnected from saved credentials: %s (profile: %s)", platform.value, profile_name)
        return _result(True, "connected", f"{platform.value} reconnected with the saved credentials.")

    if adapter is not None:
        await runner._safe_adapter_disconnect(adapter, platform)
        hand_over_held_inbound(adapter, old)
    reason = ""
    if adapter is not None:
        reason = (getattr(adapter, "fatal_error_message", "") or "").strip()
    _queue_secondary_retry(runner, profile_name, platform, old)
    message = f"{platform.value} is not connected now: {reason}" if reason else (
        f"{platform.value} could not be reconnected with the saved credentials; retrying in the background.")
    return _failed(message)


def _queue_secondary_retry(runner, profile_name: str, platform: Platform, predecessor) -> None:
    """Hand a platform whose rebuild failed to the ordinary lane so it can heal without a restart."""
    try:
        runner._schedule_secondary_profile_reconnect(profile_name, platform, predecessor)
    except Exception:  # health: allow BLE001 -- a queued retry is best effort; we reported the failure
        logger.debug("Queueing a %s reconnect for profile %s failed", platform.value, profile_name, exc_info=True)


async def _reconnect_primary(runner, platform: Platform) -> dict[str, Any]:
    """Rebuild the launch profile's own adapter (``runner.adapters``)."""
    from gateway.run import _profile_runtime_scope
    from hermes_cli.env_loader import hydrate_profile_secret_sources
    from hermes_constants import get_process_hermes_home

    home = get_process_hermes_home()
    await asyncio.to_thread(hydrate_profile_secret_sources, home)
    scope = _profile_runtime_scope(home, hydrate_secrets=False)
    platform_config, refusal = await _fresh_platform_config(platform, scope)
    if refusal is not None:
        return refusal

    old = runner.adapters.pop(platform, None)
    (getattr(runner, "_failed_platforms", None) or {}).pop(platform, None)
    if old is not None:
        await runner._bounded_adapter_teardown(old, platform)

    adapter = None
    try:
        with scope:
            adapter = await runner._create_adapter_off_loop_deps(platform, platform_config)
            if adapter is not None:
                runner._wire_adapter_handlers(adapter)
                success = await runner._connect_adapter_with_timeout(adapter, platform, is_reconnect=True)
            else:
                success = False
    except Exception as exc:  # health: allow BLE001 -- reported as a structured failure, never raised
        if adapter is not None:
            await runner._safe_adapter_disconnect(adapter, platform)
        logger.warning("Platform reconnect failed for %s: %s", platform.value, exc)
        _queue_primary_retry(runner, platform, platform_config)
        return _failed(f"Rebuild of {platform.value} failed: {type(exc).__name__}")

    if adapter is not None and success:
        runner._publish_primary_adapter(platform, adapter)
        runner.delivery_router.adapters = runner.adapters
        degraded = bool(getattr(adapter, "send_path_degraded", False))
        runner._update_platform_runtime_status(
            platform.value, platform_state="retrying" if degraded else "connected",
            error_code=None, error_message=None,
        )
        logger.info("Platform reconnected from saved credentials: %s (profile: launch)", platform.value)
        return _result(True, "connected", f"{platform.value} reconnected with the saved credentials.")

    reason = ""
    if adapter is not None:
        await runner._safe_adapter_disconnect(adapter, platform)
        reason = (getattr(adapter, "fatal_error_message", "") or "").strip()
    _queue_primary_retry(runner, platform, platform_config)
    message = f"{platform.value} is not connected now: {reason}" if reason else (
        f"{platform.value} could not be reconnected with the saved credentials; retrying in the background.")
    return _failed(message)


def _queue_primary_retry(runner, platform: Platform, platform_config) -> None:
    """Queue the launch profile's platform on the ordinary reconnect watcher (best effort)."""
    try:
        if platform not in runner._failed_platforms:
            runner._failed_platforms[platform] = runner._reconnect_queue_entry(
                platform, None, platform_config, attempts=1, delay=5)
        runner._ensure_reconnect_watcher_running()
    except Exception:  # health: allow BLE001 -- a queued retry is best effort; we reported the failure
        logger.debug("Queueing a %s reconnect failed", platform.value, exc_info=True)


async def reconnect_platform(runner, profile_name: str, platform_value: str) -> dict[str, Any]:
    """Stop and rebuild ONE platform's adapter for ONE profile from the credentials on disk.

    Public seam behind the ``reconnect-platform`` control verb (the dashboard's channel editor).
    Returns ``{"ok", "state", "message"}``; ``ok`` is True only when a NEW adapter really connected.
    A profile that is not served by this gateway, a gateway that is stopping, or a platform whose
    saved configuration is incomplete is refused before the live adapter is touched.
    """
    if not getattr(runner, "_running", False):
        return _failed("Gateway is not running; a restart is needed to apply saved credentials.", state="gateway_unavailable")
    if getattr(runner, "_draining", False):
        return _failed("Gateway is stopping; save applies on the next start.", state="gateway_unavailable")
    try:
        platform = Platform(str(platform_value))
    except ValueError:
        return _failed(f"Unknown platform: {platform_value}", state="unsupported")

    active = getattr(runner, "_primary_profile_name", None) or "default"
    name = (profile_name or "").strip() or active
    if name == active:
        return await _reconnect_primary(runner, platform)
    if name == "default":
        # A caller naming "default" while the launch profile is a named profile means the launch
        # profile's own adapters; anything else must be a served secondary.
        return await _reconnect_primary(runner, platform)
    return await _reconnect_secondary(runner, name, platform)


def reconnect_platform_verb(runner, main_loop: Optional[asyncio.AbstractEventLoop] = None,
                            *, wait_seconds: float = 20.0):
    """Build the ``reconnect-platform`` control-verb handler.

    Socket handlers run on an executor thread, so the coroutine is marshalled onto the gateway loop.
    ``wait_seconds`` bounds the answer: a platform whose connect outlasts it keeps rebuilding in the
    background and the client is told the truth (``state: "pending"``), never a fake success.
    """
    loop = main_loop

    def handler(params: dict) -> dict[str, Any]:
        profile_name = str(params.get("profile") or "").strip()
        platform_value = str(params.get("platform") or "").strip()
        if not platform_value:
            return _failed("platform is required", state="unsupported")
        target_loop = loop or asyncio.get_event_loop()
        future = asyncio.run_coroutine_threadsafe(
            reconnect_platform(runner, profile_name, platform_value), target_loop)
        try:
            return future.result(timeout=wait_seconds)
        except TimeoutError:
            return _failed(
                f"{platform_value} rebuild is still running in the background; refresh to see the result.",
                state="pending")
        except Exception as exc:  # health: allow BLE001 -- a verb must answer, never raise
            logger.warning("reconnect-platform verb failed", exc_info=True)
            return _failed(f"{type(exc).__name__}: {exc}")

    return handler
