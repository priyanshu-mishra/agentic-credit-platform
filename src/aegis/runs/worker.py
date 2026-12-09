"""``aegis worker``: lease queued runs, execute the graph, record the outcome.

At-least-once: a crashed worker's lease expires and the run is re-queued; the graph resumes
from its checkpoint. A worker that loses its lease (``LeaseLost``) just stops.
"""

from __future__ import annotations

import argparse
import contextlib
import logging
import os
import socket
import threading
import time
import uuid
from collections.abc import Sequence
from typing import TYPE_CHECKING

from aegis.config import Settings
from aegis.runs.repository import LeaseLost, RunRepository
from aegis.runs.services import DbRunServices

if TYPE_CHECKING:
    from aegis.data.repository import Repository
    from aegis.harness.providers import ModelProvider
    from aegis.tools.registry import ToolRegistry

logger = logging.getLogger(__name__)

HEARTBEAT_SECONDS = 10.0


def _build_provider(settings: Settings) -> ModelProvider:
    from aegis.harness.factory import build_provider

    return build_provider(settings)


def _build_tools(repo: Repository) -> ToolRegistry:
    from aegis.tools.registry import build_registry

    return build_registry(repo)


def _heartbeat(
    runs: RunRepository, run_id: str, owner: str, epoch: int, stop: threading.Event
) -> None:
    while not stop.wait(HEARTBEAT_SECONDS):
        try:
            if not runs.heartbeat(run_id, owner, epoch):
                return
        except Exception as exc:  # transient DB error: the next beat retries before expiry
            logger.warning("heartbeat failed (%s)", type(exc).__name__)


def run_one(runs: RunRepository, repo: Repository, settings: Settings, owner: str) -> bool:
    """Process at most one queued run. Returns whether a run was leased."""
    from aegis.orchestration.graph import execute  # lazy: tests monkeypatch it

    runs.requeue_expired()
    leased = runs.lease_next(owner)
    if leased is None:
        return False
    run, epoch = leased
    stop = threading.Event()
    beat = threading.Thread(
        target=_heartbeat, args=(runs, run.run_id, owner, epoch, stop), daemon=True
    )
    beat.start()
    try:
        services = DbRunServices(
            runs=runs,
            run=run,
            epoch=epoch,
            provider=_build_provider(settings),
            tools=_build_tools(repo),
            repo=repo,
        )
        try:
            outcome, error = execute(services)
        except LeaseLost:
            raise
        except Exception as exc:  # the graph should not raise; fail the run, never leak details
            logger.error("graph crashed (%s)", type(exc).__name__)
            outcome, error = "failed", f"internal error ({type(exc).__name__})"
        runs.set_status(run.run_id, epoch, outcome, error=error)
    except LeaseLost:
        logger.warning("lease lost for %s; stopping", run.run_id)
    except Exception as exc:  # setup failure (e.g. provider/tool construction)
        logger.error("run setup failed (%s)", type(exc).__name__)
        with contextlib.suppress(LeaseLost):
            runs.set_status(
                run.run_id, epoch, "failed", error=f"setup failed ({type(exc).__name__})"
            )
    finally:
        stop.set()
    return True


def worker_main(argv: Sequence[str]) -> int:
    parser = argparse.ArgumentParser(prog="aegis worker")
    parser.add_argument("--once", action="store_true", help="process at most one run, then exit")
    parser.add_argument("--poll-seconds", type=float, default=1.0)
    args = parser.parse_args(list(argv))

    from aegis.data.repository import create_repository
    from aegis.runs.repository import create_run_repository

    settings = Settings(_env_file=".env")
    repo = create_repository(settings)
    runs = create_run_repository(settings)
    owner = f"{socket.gethostname()}:{os.getpid()}:{uuid.uuid4().hex[:8]}"
    try:
        while True:
            worked = run_one(runs, repo, settings, owner)
            if args.once:
                return 0
            if not worked:
                time.sleep(args.poll_seconds)
    except KeyboardInterrupt:
        return 0
    finally:
        runs.dispose()
        repo.dispose()
