from __future__ import annotations

import random

import httpx
import pytest

from aegis.data.sources.sec import (
    DisallowedHostError,
    InvalidUserAgentError,
    SecClient,
    SecHttpError,
    companyfacts_url,
    submissions_file_url,
    submissions_url,
)

UA = "Test Person test.person@example.com"
URL = "https://data.sec.gov/submissions/CIK0001090727.json"


class FakeTime:
    def __init__(self) -> None:
        self.now = 100.0
        self.sleeps: list[float] = []

    def clock(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.sleeps.append(seconds)
        self.now += seconds


def make_client(handler: httpx.MockTransport, fake: FakeTime, **kwargs: float | int) -> SecClient:
    return SecClient(
        UA,
        transport=handler,
        sleep=fake.sleep,
        clock=fake.clock,
        rng=random.Random(1),  # noqa: S311
        **kwargs,  # type: ignore[arg-type]
    )


class Recorder:
    def __init__(self, responses: list[httpx.Response]) -> None:
        self.responses = responses
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        index = min(len(self.requests) - 1, len(self.responses) - 1)
        return self.responses[index]


def test_success_sends_headers() -> None:
    rec = Recorder([httpx.Response(200, content=b"{}")])
    client = make_client(httpx.MockTransport(rec), FakeTime())
    assert client.get(URL) == b"{}"
    req = rec.requests[0]
    assert req.headers["User-Agent"] == UA
    assert req.headers["Accept"] == "application/json"
    assert "gzip" in req.headers["Accept-Encoding"]


@pytest.mark.parametrize(
    "url",
    [
        "http://data.sec.gov/submissions/CIK0001090727.json",
        "https://evil.example.com/x.json",
        "https://data.sec.gov.evil.com/x.json",
        "ftp://data.sec.gov/x",
    ],
)
def test_disallowed_url_rejected_before_request(url: str) -> None:
    rec = Recorder([httpx.Response(200)])
    client = make_client(httpx.MockTransport(rec), FakeTime())
    with pytest.raises(DisallowedHostError):
        client.get(url)
    assert rec.requests == []


def test_redirect_not_followed() -> None:
    rec = Recorder([httpx.Response(302, headers={"Location": "https://evil.example.com/"})])
    client = make_client(httpx.MockTransport(rec), FakeTime())
    with pytest.raises(SecHttpError) as info:
        client.get(URL)
    assert info.value.status == 302
    assert len(rec.requests) == 1


@pytest.mark.parametrize("ua", ["", "NoEmail", "justme@example.com", "  ", "Name email"])
def test_invalid_user_agent_rejected_before_request(ua: str) -> None:
    rec = Recorder([httpx.Response(200)])
    with pytest.raises(InvalidUserAgentError):
        SecClient(ua, transport=httpx.MockTransport(rec))
    assert rec.requests == []


def test_invalid_user_agent_is_value_error() -> None:
    with pytest.raises(ValueError):
        SecClient("bad")


def test_429_then_200_honors_retry_after() -> None:
    rec = Recorder(
        [httpx.Response(429, headers={"Retry-After": "7"}), httpx.Response(200, content=b"ok")]
    )
    fake = FakeTime()
    client = make_client(httpx.MockTransport(rec), fake)
    assert client.get(URL) == b"ok"
    assert len(rec.requests) == 2
    assert fake.sleeps[0] == 7.0  # Retry-After larger than 1s + jitter


def test_backoff_exponential_with_jitter() -> None:
    rec = Recorder([httpx.Response(503), httpx.Response(503), httpx.Response(200, content=b"x")])
    fake = FakeTime()
    client = make_client(httpx.MockTransport(rec), fake)
    client.get(URL)
    assert 1.0 <= fake.sleeps[0] < 1.5
    assert 2.0 <= fake.sleeps[1] < 2.5


def test_retry_after_capped() -> None:
    rec = Recorder([httpx.Response(429, headers={"Retry-After": "9999"}), httpx.Response(200)])
    fake = FakeTime()
    make_client(httpx.MockTransport(rec), fake).get(URL)
    assert fake.sleeps[0] == 60.0


def test_500_exhausts_after_four_attempts() -> None:
    rec = Recorder([httpx.Response(500)])
    client = make_client(httpx.MockTransport(rec), FakeTime())
    with pytest.raises(SecHttpError) as info:
        client.get(URL)
    assert len(rec.requests) == 4
    assert info.value.attempts == 4
    assert info.value.status == 500


def test_404_not_retried() -> None:
    rec = Recorder([httpx.Response(404)])
    client = make_client(httpx.MockTransport(rec), FakeTime())
    with pytest.raises(SecHttpError) as info:
        client.get(URL)
    assert len(rec.requests) == 1
    assert info.value.status == 404


def test_timeout_is_retried() -> None:
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] < 3:
            raise httpx.ConnectTimeout("slow", request=request)
        return httpx.Response(200, content=b"ok")

    client = make_client(httpx.MockTransport(handler), FakeTime())
    assert client.get(URL) == b"ok"
    assert calls["n"] == 3


def test_rate_spacing_at_five_per_second() -> None:
    fake = FakeTime()
    starts: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        starts.append(fake.now)
        return httpx.Response(200)

    client = make_client(httpx.MockTransport(handler), fake)
    for _ in range(3):
        client.get(URL)
    assert len(starts) == 3
    assert starts[1] - starts[0] >= 0.2 - 1e-9
    assert starts[2] - starts[1] >= 0.2 - 1e-9


def test_user_agent_never_in_exception_messages() -> None:
    rec = Recorder([httpx.Response(500)])
    client = make_client(httpx.MockTransport(rec), FakeTime())
    with pytest.raises(SecHttpError) as info:
        client.get(URL)
    assert UA not in str(info.value)
    assert "example.com" not in str(info.value)
    with pytest.raises(InvalidUserAgentError) as bad:
        SecClient("secret@example.com")
    assert "secret@example.com" not in str(bad.value)


def test_url_helpers() -> None:
    assert companyfacts_url("0001090727") == (
        "https://data.sec.gov/api/xbrl/companyfacts/CIK0001090727.json"
    )
    assert submissions_url("0001090727") == URL
    assert submissions_file_url("CIK0001090727-submissions-001.json").endswith(
        "/submissions/CIK0001090727-submissions-001.json"
    )
    with pytest.raises(ValueError):
        submissions_file_url("../etc/passwd")
    with pytest.raises(ValueError):
        companyfacts_url("123")
