"""
contest_store.py — Runs the rain prediction contest in the background.

Scoring every model takes too long for a page load, so a thread does it
when first asked and then once a day. Until the first run finishes there
is nothing to show.
"""

import logging
import threading
import time

from analytics.contest import contest_scoreboard, predict_now, train_all
from db import DB_PATH

REFRESH_SECONDS = 86400
RETRY_SECONDS = 3600

_lock = threading.Lock()
_state = {"board": None, "trained": [], "due": 0.0, "running": False}


def _run():
    wait = RETRY_SECONDS
    try:
        board, trained = contest_scoreboard(DB_PATH), train_all(DB_PATH)
        with _lock:
            _state.update(board=board, trained=trained)
        wait = REFRESH_SECONDS
    except Exception:
        logging.exception("The rain prediction contest failed")
    finally:
        with _lock:
            _state.update(running=False, due=time.monotonic() + wait)


def get_contest() -> dict | None:
    """
    The latest scores, with each model's current prediction in "now".

    Returns {"working": True} during the first run, or None if it failed.
    """
    with _lock:
        if not _state["running"] and time.monotonic() >= _state["due"]:
            _state["running"] = True
            threading.Thread(target=_run, daemon=True).start()
        board, trained, running = _state["board"], _state["trained"], _state["running"]
    if board is None:
        return {"working": True} if running else None
    return {**board, "now": predict_now(DB_PATH, trained)}
