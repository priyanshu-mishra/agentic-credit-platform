"""SEC EDGAR client: host allowlist, declared User-Agent, rate limit, bounded retries.

The User-Agent is validated (fail closed) and never logged or placed in exception text.
"""

from __future__ import annotations

import random
import re
import time
from collections.abc import Callable
from urllib.parse import urlsplit

import httpx

ALLOWED_HOSTS = frozenset({"data.sec.gov", "www.sec.gov"})
_UA_PATTERN = re.compile(r"^[^\s@].*\s\S+@\S+\.\S+$")
_CIK_PATTERN = re.compile(r"^\d{10}$")
_SUBMISSIONS_FILE_PATTERN = re.compile(r"^CIK\d{10}-submissions-\d{3}\.json$")
_MAX_BACKOFF_SECONDS = 60.0
_RETRYABLE_STATUS = frozenset({429})


class SecClientError(Exception):
    """Base class for SEC client failures."""


class InvalidUserAgentError(SecClientError, ValueError):
    """User-Agent missing or not of the form 'Name email@domain.tld'."""


class DisallowedHostError(SecClientError, ValueError):
    """URL is not https or its host is not on the allowlist."""


class SecHttpError(SecClientError):
    def __init__(self, message: str, *, status: int | None = None, attempts: int = 0) -> None:
        super().__init__(message)
        self.status = status
        self.attempts = attempts


def companyfacts_url(cik: str) -> str:
    _check_cik(cik)
    return f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json"


def submissions_url(cik: str) -> str:
    _check_cik(cik)
    return f"https://data.sec.gov/submissions/CIK{cik}.json"


def submissions_file_url(name: str) -> str:
    if not _SUBMISSIONS_FILE_PATTERN.match(name):
        raise ValueError("invalid submissions history file name")
    return f"https://data.sec.gov/submissions/{name}"


def _check_cik(cik: str) -> None:
    if not _CIK_PATTERN.match(cik):
        raise ValueError("cik must be a 10-digit string")


class SecClient:
    def __init__(
        self,
        user_agent: str,
        *,
        transport: httpx.BaseTransport | None = None,
        max_rate_per_sec: float = 5.0,
        max_retries: int = 3,
        timeout_seconds: float = 10.0,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        rng: random.Random | None = None,
    ) -> None:
        if not isinstance(user_agent, str) or not _UA_PATTERN.match(user_agent.strip()):
            raise InvalidUserAgentError("user agent must look like 'Name email@domain.tld'")
        if max_rate_per_sec <= 0 or max_retries < 0:
            raise ValueError("invalid rate or retry configuration")
        self._headers = {
            "User-Agent": user_agent.strip(),
            "Accept-Encoding": "gzip, deflate",
            "Accept": "application/json",
        }
        self._http = httpx.Client(
            transport=transport, timeout=timeout_seconds, follow_redirects=False
        )
        self._interval = 1.0 / max_rate_per_sec
        self._max_retries = max_retries
        self._sleep = sleep
        self._clock = clock
        self._rng = rng or random.Random()  # noqa: S311 - backoff jitter, not security
        self._last_start: float | None = None

    def close(self) -> None:
        self._http.close()

    def __enter__(self) -> SecClient:
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    def get(self, url: str) -> bytes:
        parts = urlsplit(url)
        if parts.scheme != "https" or parts.hostname not in ALLOWED_HOSTS:
            raise DisallowedHostError("URL must be https on an allowlisted SEC host")
        attempts = 0
        while True:
            attempts += 1
            self._throttle()
            retry_after: float | None = None
            status: int | None = None
            try:
                response = self._http.get(url, headers=self._headers)
            except (httpx.TimeoutException, httpx.TransportError):
                failure = "transport error or timeout"
            else:
                status = response.status_code
                if status == 200:
                    return response.content
                if 300 <= status < 400:
                    raise SecHttpError(
                        f"unexpected redirect (status {status}); not followed",
                        status=status,
                        attempts=attempts,
                    )
                if status not in _RETRYABLE_STATUS and status < 500:
                    raise SecHttpError(
                        f"request failed with status {status}", status=status, attempts=attempts
                    )
                failure = f"status {status}"
                retry_after = _parse_retry_after(response.headers.get("Retry-After"))
            if attempts > self._max_retries:
                raise SecHttpError(
                    f"giving up after {attempts} attempts ({failure})",
                    status=status,
                    attempts=attempts,
                )
            delay = 1.0 * 2 ** (attempts - 1) + self._rng.uniform(0.0, 0.5)
            if retry_after is not None:
                delay = max(delay, retry_after)
            self._sleep(min(delay, _MAX_BACKOFF_SECONDS))

    def _throttle(self) -> None:
        now = self._clock()
        if self._last_start is not None:
            wait = self._last_start + self._interval - now
            if wait > 0:
                self._sleep(wait)
                now = self._clock()
        self._last_start = now


def _parse_retry_after(value: str | None) -> float | None:
    if value is None:
        return None
    try:
        seconds = float(value.strip())
    except ValueError:
        return None
    return seconds if seconds >= 0 else None
