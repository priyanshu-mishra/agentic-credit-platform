from __future__ import annotations

import socket

import pytest

from tests.conftest import NetworkBlockedError


def test_outbound_connection_is_blocked() -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        with pytest.raises(NetworkBlockedError):
            sock.connect(("203.0.113.1", 80))  # TEST-NET-3, never routable
    finally:
        sock.close()


def test_dns_lookup_is_blocked() -> None:
    with pytest.raises(NetworkBlockedError):
        socket.getaddrinfo("example.com", 443)


def test_create_connection_is_blocked() -> None:
    with pytest.raises(NetworkBlockedError):
        socket.create_connection(("203.0.113.1", 443), timeout=0.1)


def test_gethostbyname_is_blocked() -> None:
    with pytest.raises(NetworkBlockedError):
        socket.gethostbyname("example.com")


def test_udp_sendto_is_blocked() -> None:
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        with pytest.raises(NetworkBlockedError):
            sock.sendto(b"x", ("203.0.113.1", 53))
    finally:
        sock.close()
