"""Test-wide guards: no outbound network, deterministic settings.

Limitation: the guard patches Python's ``socket`` module (connect, connect_ex, sendto and
the resolver functions). Native code (libpq inside psycopg, uvloop) bypasses it, so tests
must only point those at loopback addresses; the db integration test enforces this.
"""

from __future__ import annotations

import os
import socket
from collections.abc import Iterator
from typing import Any

import pytest

from aegis.config import get_settings

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "::1", "localhost"})


class NetworkBlockedError(RuntimeError):
    """Raised when a test attempts a non-loopback network connection."""


def _host_of(address: Any) -> str | None:
    if isinstance(address, tuple) and address:
        return str(address[0])
    return None


@pytest.fixture(autouse=True, scope="session")
def _block_network() -> Iterator[None]:
    real_connect = socket.socket.connect
    real_connect_ex = socket.socket.connect_ex
    real_getaddrinfo = socket.getaddrinfo

    def _check(sock: socket.socket, address: Any) -> None:
        if sock.family == getattr(socket, "AF_UNIX", object()):
            return
        host = _host_of(address)
        if host not in LOOPBACK_HOSTS:
            raise NetworkBlockedError(f"network disabled in tests: {host!r}")

    def guarded_connect(self: socket.socket, address: Any) -> None:
        _check(self, address)
        real_connect(self, address)

    def guarded_connect_ex(self: socket.socket, address: Any) -> int:
        _check(self, address)
        return real_connect_ex(self, address)

    def guarded_getaddrinfo(host: Any, *args: Any, **kwargs: Any) -> Any:
        if host is not None and str(host) not in LOOPBACK_HOSTS:
            raise NetworkBlockedError(f"DNS disabled in tests: {host!r}")
        return real_getaddrinfo(host, *args, **kwargs)

    def guarded_resolver(real: Any) -> Any:
        def wrapper(host: Any, *args: Any, **kwargs: Any) -> Any:
            if str(host) not in LOOPBACK_HOSTS:
                raise NetworkBlockedError(f"DNS disabled in tests: {host!r}")
            return real(host, *args, **kwargs)

        return wrapper

    real_sendto = socket.socket.sendto

    def guarded_sendto(self: socket.socket, data: Any, *args: Any) -> int:
        _check(self, args[-1])
        result: int = real_sendto(self, data, *args)
        return result

    mp = pytest.MonkeyPatch()
    for name in ("gethostbyname", "gethostbyname_ex", "gethostbyaddr"):
        mp.setattr(socket, name, guarded_resolver(getattr(socket, name)))
    mp.setattr(socket.socket, "sendto", guarded_sendto)
    mp.setattr(socket.socket, "connect", guarded_connect)
    mp.setattr(socket.socket, "connect_ex", guarded_connect_ex)
    mp.setattr(socket, "getaddrinfo", guarded_getaddrinfo)
    yield
    mp.undo()


@pytest.fixture(autouse=True)
def _clean_settings(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for key in list(os.environ):
        if key.startswith("AEGIS_") and key != "AEGIS_TEST_DATABASE_URL":
            monkeypatch.delenv(key)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
