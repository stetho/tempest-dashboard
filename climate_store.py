"""
climate_store.py — Keeps a local copy of the ERA5 archive for the History tab.

The two 30-year climates never change, so they're downloaded once and saved
next to the weather database. The recent days, used to work out how the
station differs from ERA5, are refreshed once a day.
"""

import datetime
import json
import logging
import os
import threading
import time
from pathlib import Path

from analytics.climate import (
    ARCHIVE_DELAY_DAYS, BASELINES, compare_history, fetch_archive, station_days,
)
from db import DB_PATH, get_connection

logger = logging.getLogger(__name__)

CACHE_PATH = Path(os.getenv("CLIMATE_CACHE_PATH", str(DB_PATH.parent / "climate_cache.json")))
RESULT_SECONDS = 600            # how long a finished comparison is reused
RETRY_SECONDS = 600             # wait after a failed download before trying again
# The 60-year download uses up Open-Meteo's free allowance for that minute, so
# the small one straight after it can be refused. That one can be retried sooner.
SMALL_RETRY_SECONDS = 90

_lock = threading.Lock()
_archive: dict | None = None    # location, baseline, recent, recent_start, recent_fetched
_result: tuple[float, dict] | None = None
_retry_at = 0.0


def _load() -> dict:
    try:
        return json.loads(CACHE_PATH.read_text())
    except (OSError, ValueError):
        return {}


def _save(archive: dict) -> None:
    """Write via a temporary file, so a crash can't leave half a cache behind."""
    try:
        partial = CACHE_PATH.with_suffix(".tmp")
        partial.write_text(json.dumps(archive))
        partial.replace(CACHE_PATH)
    except OSError as error:
        logger.warning("Could not save %s, keeping it in memory: %s", CACHE_PATH, error)


def _get_archive(latitude: float, longitude: float, first_day: str) -> list[dict]:
    global _archive
    today = datetime.date.today()
    location = [latitude, longitude]

    archive = _archive or _load()
    if archive.get("location") != location:
        archive = {"location": location}

    changed = False
    if "baseline" not in archive:
        start = min(first for first, _ in BASELINES.values())
        end = max(last for _, last in BASELINES.values())
        archive["baseline"] = fetch_archive(latitude, longitude, f"{start}-01-01", f"{end}-12-31")
        _archive = archive
        _save(archive)          # now, so a later failure or a restart can't lose it

    last_day = (today - datetime.timedelta(days=ARCHIVE_DELAY_DAYS)).isoformat()
    stale = archive.get("recent_fetched") != today.isoformat() or archive.get("recent_start") != first_day
    if stale and first_day <= last_day:
        try:
            archive["recent"] = fetch_archive(latitude, longitude, first_day, last_day)
            archive["recent_start"] = first_day
            archive["recent_fetched"] = today.isoformat()
            changed = True
        except Exception as error:
            if not archive.get("recent"):
                _archive = archive
                raise
            logger.warning("Could not refresh recent archive days, using the last copy: %s", error)

    _archive = archive
    if changed:
        _save(archive)
    return archive["baseline"] + archive.get("recent", [])


def get_history(latitude: float, longitude: float, poll_interval: int = 600) -> dict:
    """
    The station's history compared with the local climate.

    Raises:
        RuntimeError: If the archive can't be downloaded, or couldn't be
            a short while ago.
    """
    global _result, _retry_at
    with _lock:
        now = time.monotonic()
        if _result and now - _result[0] < RESULT_SECONDS:
            return _result[1]
        if now < _retry_at:
            raise RuntimeError("The climate archive is unavailable")

        with get_connection() as conn:
            rows = conn.execute("""
                SELECT timestamp, air_temperature, precip_accum_local_day
                FROM observations
                ORDER BY timestamp ASC
            """).fetchall()
        station = station_days([dict(row) for row in rows], poll_interval=poll_interval)
        first_day = station[0]["date"] if station else datetime.date.today().isoformat()

        try:
            archive = _get_archive(latitude, longitude, first_day)
        except Exception as error:
            have_baseline = bool(_archive and "baseline" in _archive)
            _retry_at = time.monotonic() + (SMALL_RETRY_SECONDS if have_baseline else RETRY_SECONDS)
            logger.warning("Could not download the climate archive: %s", error)
            raise RuntimeError("The climate archive is unavailable") from error

        _retry_at = 0.0
        result = compare_history(station, archive)
        _result = (now, result)
        return result
