"""ESEF adapter tests: synthetic inputs, no network, no Arelle (except one optional e2e test)."""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import zipfile
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest

from aegis.contracts.financial import IssuerConfig
from aegis.contracts.ids import sha256_hex
from aegis.data import raw_store
from aegis.data.esef_ingest import LICENSE_NOTE, esef_ingest_main
from aegis.data.raw_store import ArtifactIntegrityError, RawStore, default_store, local_store
from aegis.data.sources import esef
from aegis.data.sources.esef import (
    EsefExtractionError,
    EsefPackageError,
    EsefUnavailableError,
    RawFact,
    filter_facts,
    serialise_facts,
    validate_package,
)

LEI = "529900HP2OVEEQFJ9602"
NOW = datetime(2026, 12, 8, 12, 0, tzinfo=UTC)
PUBLISHED = datetime(2026, 3, 5, 6, 30, tzinfo=UTC)
URL = "https://example.com/dhl-2025-annual-report.zip"
EUR = (("http://www.xbrl.org/2003/iso4217", "EUR"),)
ARELLE = importlib.util.find_spec("arelle") is not None


def issuer(
    lei: str | None = LEI, forms: tuple[str, ...] = ("ESEF-AFR",), cik: str | None = None
) -> IssuerConfig:
    return IssuerConfig(
        issuer_id="DHL",
        name="DHL Group",
        cik=cik,
        lei=lei,
        country="DE",
        accounting_standard="ifrs-full",
        reporting_currency="EUR",
        fiscal_year_end="12-31",
        frequency="annual",
        allowed_forms=forms,
    )


def fact(**overrides: Any) -> RawFact:
    base: dict[str, Any] = {
        "locator": "id:f1",
        "concept": "Revenue",
        "namespace": "https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full",
        "prefix": "ifrs-full",
        "is_numeric": True,
        "is_nil": False,
        "has_dimensions": False,
        "unit_numerators": EUR,
        "unit_denominators": (),
        "period_kind": "duration",
        "period_start": "2025-01-01",
        "period_end": "2025-12-31",
        "value": Decimal("84199000000"),
        "decimals": "-6",
    }
    base.update(overrides)
    return RawFact(**base)


def serialise(facts: list[RawFact], **kw: Any) -> bytes:
    args: dict[str, Any] = {
        "issuer_id": "DHL",
        "lei": LEI,
        "published_at": PUBLISHED,
        "source_url": URL,
        "package_sha256": "a" * 64,
        "package_name": "p.zip",
        "report_entry": "p/reports/r.xhtml",
        "extractor_version": "2.48.1",
    }
    args.update(kw)
    ids = [(esef.LEI_SCHEME, LEI)]
    return serialise_facts(facts, ids, **args)


def make_zip(path: Path, members: dict[str, str]) -> Path:
    with zipfile.ZipFile(path, "w") as archive:
        for name, content in members.items():
            archive.writestr(name, content)
    return path


GOOD = {
    "p/META-INF/taxonomyPackage.xml": "<x/>",
    "p/reports/r.xhtml": "<html/>",
}


# ------------------------------------------------------------------ package validation


def test_validate_package_good(tmp_path: Path) -> None:
    info = validate_package(make_zip(tmp_path / "a.zip", GOOD))
    assert info.report_members == ("p/reports/r.xhtml",)
    assert info.member_count == 2


def test_validate_package_report_package_json_and_html(tmp_path: Path) -> None:
    members = {"META-INF/reportPackage.json": "{}", "reports/b.html": "x", "reports/a.xhtml": "x"}
    info = validate_package(make_zip(tmp_path / "a.zip", members))
    assert info.report_members == ("reports/a.xhtml", "reports/b.html")


def test_validate_package_missing_meta_inf(tmp_path: Path) -> None:
    path = make_zip(tmp_path / "a.zip", {"p/reports/r.xhtml": "x"})
    with pytest.raises(EsefPackageError, match="META-INF"):
        validate_package(path)


def test_validate_package_missing_reports(tmp_path: Path) -> None:
    path = make_zip(tmp_path / "a.zip", {"p/META-INF/taxonomyPackage.xml": "x", "p/a.txt": "x"})
    with pytest.raises(EsefPackageError, match="reports"):
        validate_package(path)


@pytest.mark.parametrize("name", ["../evil.txt", "p/../../evil", "/abs/evil", "C:/evil", "a\\b"])
def test_validate_package_traversal(tmp_path: Path, name: str) -> None:
    path = make_zip(tmp_path / "a.zip", {**GOOD, name: "x"})
    with pytest.raises(EsefPackageError, match="unsafe"):
        validate_package(path)


def test_validate_package_bomb_and_member_limits(tmp_path: Path) -> None:
    path = make_zip(tmp_path / "a.zip", {**GOOD, "p/big.bin": "0" * 5000})
    with pytest.raises(EsefPackageError, match="zip bomb"):
        validate_package(path, max_uncompressed=1000)
    with pytest.raises(EsefPackageError, match="too many members"):
        validate_package(path, max_members=2)


def test_validate_package_not_a_zip(tmp_path: Path) -> None:
    path = tmp_path / "a.zip"
    path.write_bytes(b"not a zip")
    with pytest.raises(EsefPackageError, match="not a readable zip"):
        validate_package(path)


def test_validate_package_rejects_symlink(tmp_path: Path) -> None:
    path = tmp_path / "a.zip"
    with zipfile.ZipFile(path, "w") as archive:
        for name, content in GOOD.items():
            archive.writestr(name, content)
        link = zipfile.ZipInfo("p/link")
        link.external_attr = 0o120777 << 16
        archive.writestr(link, "/etc/passwd")
    with pytest.raises(EsefPackageError, match="symlink"):
        validate_package(path)


# ------------------------------------------------------------------ pure filter / serialise


def test_filter_excludes_and_counts() -> None:
    facts = [
        fact(locator="id:keep"),
        fact(locator="id:dim", has_dimensions=True),
        fact(locator="id:nil", is_nil=True, value=None),
        fact(locator="id:txt", is_numeric=False, value=None),
        fact(
            locator="id:shares", unit_numerators=(("http://www.xbrl.org/2003/instance", "shares"),)
        ),
        fact(locator="id:pure", unit_numerators=(("http://www.xbrl.org/2003/instance", "pure"),)),
        fact(
            locator="id:ratio", unit_denominators=(("http://www.xbrl.org/2003/instance", "shares"),)
        ),
        fact(locator="id:multi", unit_numerators=(*EUR, *EUR)),
        fact(locator="id:nounit", unit_numerators=()),
    ]
    kept, excluded = filter_facts(facts)
    assert [f["locator"] for f in kept] == ["id:keep"]
    assert excluded == {"dimensional": 1, "non_numeric": 1, "nil": 1, "non_monetary": 5}


def test_filter_instant_vs_duration() -> None:
    instant = fact(
        locator="id:i",
        concept="Cash",
        period_kind="instant",
        period_start=None,
        period_end="2025-12-31",
    )
    kept, _ = filter_facts([fact(), instant])
    by_loc = {f["locator"]: f for f in kept}
    assert by_loc["id:i"]["period_start"] is None
    assert by_loc["id:i"]["period_end"] == "2025-12-31"
    assert by_loc["id:f1"]["period_start"] == "2025-01-01"
    assert by_loc["id:f1"]["unit"] == "EUR"


@pytest.mark.parametrize(
    "bad", ["2025-12-31T00:00:00", "2026-01-01T00:00:00Z", "2025-13-01", "", None]
)
def test_lexical_date_rejects_non_plain_dates(bad: str | None) -> None:
    with pytest.raises(EsefExtractionError):
        filter_facts([fact(period_end=bad)])


def test_lexical_end_date_is_not_shifted() -> None:
    kept, _ = filter_facts([fact(period_end="2025-12-31")])
    assert kept[0]["period_end"] == "2025-12-31"  # never end+1 day (Arelle endDatetime)


def test_forever_period_and_missing_value_fail_closed() -> None:
    with pytest.raises(EsefExtractionError, match="period kind"):
        filter_facts([fact(period_kind="forever", period_start=None, period_end=None)])
    with pytest.raises(EsefExtractionError, match="no value"):
        filter_facts([fact(value=None)])


def test_plain_decimal() -> None:
    assert esef.plain_decimal(Decimal("8.4199E+10")) == "84199000000"
    assert esef.plain_decimal(Decimal("-0")) == "0"
    assert esef.plain_decimal(Decimal("-12.50")) == "-12.50"
    with pytest.raises(EsefExtractionError):
        esef.plain_decimal(Decimal("NaN"))


def test_serialise_deterministic_and_sorted() -> None:
    a = fact(locator="id:b", concept="Revenue")
    b = fact(locator="id:a", concept="Assets", period_kind="instant", period_start=None)
    c = fact(locator="idx:3", concept="Revenue", period_start="2024-01-01", period_end="2024-12-31")
    first = serialise([a, b, c])
    second = serialise([c, b, a])
    assert first == second
    assert sha256_hex(first) == sha256_hex(second)
    doc = json.loads(first)
    assert doc["schema"] == "aegis-esef-facts/1"
    assert [f["locator"] for f in doc["facts"]] == ["id:a", "idx:3", "id:b"]
    assert (
        first == json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    )
    assert doc["published_at"] == "2026-03-05T06:30:00+00:00"
    assert doc["extractor"] == {"name": "arelle-release", "version": "2.48.1"}
    assert set(doc["excluded"]) == {"dimensional", "non_numeric", "nil", "non_monetary"}


def test_serialise_fiscal_year_end_inferred_and_override() -> None:
    older = fact(locator="id:o", period_start="2024-01-01", period_end="2024-12-31")
    quarter = fact(locator="id:q", period_start="2026-01-01", period_end="2026-03-31")
    doc = json.loads(serialise([older, fact(), quarter]))
    assert doc["fiscal_year_end"] == "2025-12-31"  # the quarter (~90 days) is ignored
    assert json.loads(serialise([fact()], fiscal_year_end="2025-06-30"))["fiscal_year_end"] == (
        "2025-06-30"
    )
    with pytest.raises(EsefExtractionError):
        serialise([fact()], fiscal_year_end="2025-06-30T00:00:00")


def test_serialise_no_year_duration_needs_override() -> None:
    instant = fact(period_kind="instant", period_start=None)
    with pytest.raises(EsefExtractionError, match="fiscal year end"):
        serialise([instant])
    assert json.loads(serialise([instant], fiscal_year_end="2025-12-31"))["facts"]


def test_serialise_rejects_bad_inputs() -> None:
    with pytest.raises(EsefExtractionError, match="https"):
        serialise([fact()], source_url="http://example.com/x.zip")
    with pytest.raises(EsefExtractionError, match="timezone"):
        serialise([fact()], published_at=datetime(2026, 3, 5, 6, 30))
    with pytest.raises(EsefExtractionError, match="no usable facts"):
        serialise([fact(has_dimensions=True)])


def test_lei_mismatch_fails_closed() -> None:
    with pytest.raises(EsefExtractionError, match="LEI"):
        serialise_facts(
            [fact()],
            [(esef.LEI_SCHEME, "5299000000000000AA00")],
            issuer_id="DHL",
            lei=LEI,
            published_at=PUBLISHED,
            source_url=URL,
            package_sha256="a" * 64,
            package_name="p.zip",
            report_entry="r",
            extractor_version="1",
        )
    with pytest.raises(EsefExtractionError, match="LEI"):  # wrong scheme
        esef.check_lei([("http://www.sec.gov/CIK", LEI)], LEI)
    with pytest.raises(EsefExtractionError, match="no context entity"):
        esef.check_lei([], LEI)
    esef.check_lei([(esef.LEI_SCHEME, LEI)], LEI)


# ------------------------------------------------------------------ Arelle missing


def test_extract_facts_without_arelle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(sys.modules, "arelle", None)
    monkeypatch.delitem(sys.modules, "arelle.Cntlr", raising=False)
    path = make_zip(tmp_path / "a.zip", GOOD)
    with pytest.raises(EsefUnavailableError, match=r"uv sync --extra esef"):
        esef.extract_facts(path, issuer=issuer(), published_at=PUBLISHED, source_url=URL)


# ------------------------------------------------------------------ CLI


class FakeExtractor:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    def __call__(self, path: Path, **kwargs: Any) -> bytes:
        self.calls.append({"path": path, **kwargs})
        return serialise(
            [fact()],
            fiscal_year_end=kwargs["fiscal_year_end"],
            published_at=kwargs["published_at"],
        )


def run_cli(
    tmp_path: Path,
    *extra: str,
    iss: IssuerConfig | None = None,
    published: str | None = "2026-03-05T06:30:00+00:00",
    url: str | None = URL,
    extractor: FakeExtractor | None = None,
    store: RawStore | None = None,
    file: Path | None = None,
) -> tuple[int, FakeExtractor]:
    zip_path = file if file is not None else make_zip(tmp_path / "dhl.zip", GOOD)
    argv = ["--issuer", "DHL", "--file", str(zip_path)]
    if published is not None:
        argv += ["--published-at", published]
    if url is not None:
        argv += ["--source-url", url]
    argv += list(extra)
    fake = extractor or FakeExtractor()
    chosen = iss or issuer()

    def lookup(issuer_id: str) -> IssuerConfig:
        if issuer_id != "DHL":
            raise KeyError(issuer_id)
        return chosen

    code = esef_ingest_main(
        argv,
        store=store if store is not None else local_store(tmp_path / "raw-local"),
        now=lambda: NOW,
        issuer_lookup=lookup,
        extractor=fake,
    )
    return code, fake


def test_cli_success_stores_both_artifacts(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    store = local_store(tmp_path / "raw-local")
    code, fake = run_cli(tmp_path, "--fiscal-year-end", "2025-12-31", store=store)
    assert code == 0
    assert fake.calls[0]["fiscal_year_end"] == "2025-12-31"
    records = {r.kind: r for r in store.records()}
    assert set(records) == {"esef_package", "esef_facts"}
    package = records["esef_package"]
    assert package.media_type == "application/zip"
    assert package.storage_key == f"esef/{package.sha256}.zip.gz"
    assert package.license_note == LICENSE_NOTE
    assert package.uri == URL
    facts = records["esef_facts"]
    assert facts.media_type == "application/json"
    assert facts.storage_key == f"esef/{facts.sha256}.json.gz"
    assert store.read(package.sha256) == (tmp_path / "dhl.zip").read_bytes()
    store.verify_all()
    out = capsys.readouterr().out
    assert package.sha256[:12] in out and facts.sha256[:12] in out
    assert "facts=1" in out and "dimensional=0" in out
    assert not (tmp_path / "raw").exists()


def test_cli_is_idempotent(tmp_path: Path) -> None:
    store = local_store(tmp_path / "raw-local")
    assert run_cli(tmp_path, store=store)[0] == 0
    assert run_cli(tmp_path, store=store)[0] == 0
    assert len(store.records()) == 2


def test_cli_refuses_reextraction_with_other_published_at(tmp_path: Path) -> None:
    # Fixing a mistyped publication time must not leave the earlier (leaking) one in place.
    store = local_store(tmp_path / "raw-local")
    assert run_cli(tmp_path, store=store, published="2026-03-04T06:30:00+00:00")[0] == 0
    assert run_cli(tmp_path, store=store, published="2026-03-05T06:30:00+00:00")[0] == 2
    assert len(store.records()) == 2


@pytest.mark.parametrize(
    "published",
    ["2026-03-05T06:30:00", "2026-03-05", "garbage", None, "2027-01-01T00:00:00+00:00"],
)
def test_cli_bad_published_at(tmp_path: Path, published: str | None) -> None:
    code, fake = run_cli(tmp_path, published=published)
    assert code == 2 and not fake.calls
    assert not (tmp_path / "raw-local").exists()


def test_cli_future_published_at_with_offset(tmp_path: Path) -> None:
    future = (NOW + timedelta(hours=1)).astimezone(UTC).isoformat()
    assert run_cli(tmp_path, published=future)[0] == 2


def test_cli_missing_lei(tmp_path: Path) -> None:
    code, fake = run_cli(tmp_path, iss=issuer(lei=None, cik="0000000001"))
    assert code == 2 and not fake.calls


def test_cli_esef_afr_not_allowed(tmp_path: Path) -> None:
    code, fake = run_cli(tmp_path, iss=issuer(forms=("10-K",)))
    assert code == 2 and not fake.calls


@pytest.mark.parametrize("url", ["http://example.com/a.zip", "ftp://example.com/a.zip", None])
def test_cli_non_https_url(tmp_path: Path, url: str | None) -> None:
    code, fake = run_cli(tmp_path, url=url)
    assert code == 2 and not fake.calls


def test_cli_unknown_issuer_and_missing_file(tmp_path: Path) -> None:
    argv = ["--issuer", "NOPE", "--file", str(tmp_path / "x.zip")]
    argv += ["--published-at", "2026-03-05T06:30:00+00:00", "--source-url", URL]
    code = esef_ingest_main(
        argv, now=lambda: NOW, issuer_lookup=lambda i: (_ for _ in ()).throw(KeyError(i))
    )
    assert code == 2
    assert run_cli(tmp_path, file=tmp_path / "missing.zip")[0] == 2


def test_cli_extraction_error_stores_nothing(tmp_path: Path) -> None:
    def failing(path: Path, **kwargs: Any) -> bytes:
        raise EsefExtractionError("boom")

    store = local_store(tmp_path / "raw-local")
    code, _ = run_cli(tmp_path, extractor=failing, store=store)  # type: ignore[arg-type]
    assert code == 2 and store.records() == ()


# ------------------------------------------------------------------ raw store generalisation


def test_default_store_merges_sec_and_local(tmp_path: Path) -> None:
    sec = RawStore(tmp_path / "raw")
    sec_rec, _ = sec.put(
        b'{"s":1}',
        uri="https://data.sec.gov/a.json",
        issuer_id="UPS",
        kind="sec_submissions",
        media_type="application/json",
        fetched_at=NOW,
        license_note="n",
    )
    local = local_store(tmp_path / "raw-local")
    zip_rec, _ = local.put(
        b"PKzip",
        uri=URL,
        issuer_id="DHL",
        kind="esef_package",
        media_type="application/zip",
        fetched_at=NOW,
        license_note="n",
    )
    merged = default_store(tmp_path / "raw", tmp_path / "raw-local")
    assert {r.sha256 for r in merged.records()} == {sec_rec.sha256, zip_rec.sha256}
    assert merged.read(sec_rec.sha256) == b'{"s":1}'
    assert merged.read(zip_rec.sha256) == b"PKzip"
    with pytest.raises(ArtifactIntegrityError):
        merged.read("0" * 64)


def test_default_store_without_local_store(tmp_path: Path) -> None:
    sec = RawStore(tmp_path / "raw")
    rec, _ = sec.put(
        b"{}",
        uri="https://data.sec.gov/a.json",
        issuer_id="UPS",
        kind="sec_submissions",
        media_type="application/json",
        fetched_at=NOW,
        license_note="n",
    )
    merged = default_store(tmp_path / "raw", tmp_path / "does-not-exist")
    assert merged.records() == (rec,)
    assert merged.read(rec.sha256) == b"{}"


def test_default_store_uses_committed_sec_manifest() -> None:
    merged = default_store(local_root=Path("/nonexistent-raw-local"))
    committed = RawStore().records()
    assert merged.records() == committed
    assert all(
        r.storage_key.startswith("sec/") and r.storage_key.endswith(".json.gz") for r in committed
    )


def test_unsupported_media_type_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="media type"):
        RawStore(tmp_path).put(
            b"x",
            uri="https://data.sec.gov/a",
            issuer_id="UPS",
            kind="sec_submissions",
            media_type="text/plain",
            fetched_at=NOW,
            license_note="n",
        )


def test_local_root_is_gitignored() -> None:
    root = raw_store.LOCAL_ROOT
    assert root.name == "raw-local" and root.parent.name == "data"
    repo = root.parents[1]
    result = subprocess.run(
        ["git", "check-ignore", "-q", "data/raw-local/esef/x.zip.gz"],  # noqa: S607
        cwd=repo,
        check=False,
        capture_output=True,
    )
    if result.returncode == 128:
        pytest.skip("not a git work tree")
    assert result.returncode == 0


# ------------------------------------------------------------------ optional Arelle end to end

XSD = """<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xbrli="http://www.xbrl.org/2003/instance"
 targetNamespace="http://example.com/ext" elementFormDefault="qualified">
 <xs:import namespace="http://www.xbrl.org/2003/instance"
  schemaLocation="http://www.xbrl.org/2003/xbrl-instance-2003-12-31.xsd"/>
 <xs:element name="Revenue" id="ext_Revenue" type="xbrli:monetaryItemType"
  substitutionGroup="xbrli:item" xbrli:periodType="duration" nillable="true"/>
 <xs:element name="Cash" id="ext_Cash" type="xbrli:monetaryItemType"
  substitutionGroup="xbrli:item" xbrli:periodType="instant" nillable="true"/>
 <xs:element name="Note" id="ext_Note" type="xbrli:stringItemType"
  substitutionGroup="xbrli:item" xbrli:periodType="duration" nillable="true"/>
</xs:schema>"""

IDENT = f'<xbrli:identifier scheme="http://standards.iso.org/iso/17442">{LEI}</xbrli:identifier>'
XHTML = f"""<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:ix="http://www.xbrl.org/2013/inlineXBRL"
 xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:ext="http://example.com/ext"
 xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:link="http://www.xbrl.org/2003/linkbase"
 xmlns:xlink="http://www.w3.org/1999/xlink"
 xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<head><title>t</title></head><body>
<div style="display:none"><ix:header><ix:references>
<link:schemaRef xlink:type="simple" xlink:href="ext.xsd"/></ix:references><ix:resources>
<xbrli:context id="d"><xbrli:entity>{IDENT}</xbrli:entity><xbrli:period>
<xbrli:startDate>2025-01-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate>
</xbrli:period></xbrli:context>
<xbrli:context id="i"><xbrli:entity>{IDENT}</xbrli:entity><xbrli:period>
<xbrli:instant>2025-12-31</xbrli:instant></xbrli:period></xbrli:context>
<xbrli:unit id="eur"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit>
</ix:resources></ix:header></div>
<p><ix:nonFraction id="f1" name="ext:Revenue" contextRef="d" unitRef="eur" decimals="-6"
 scale="6">84199</ix:nonFraction>
<ix:nonFraction name="ext:Cash" contextRef="i" unitRef="eur" decimals="-6" scale="6"
 sign="-">5</ix:nonFraction>
<ix:nonFraction name="ext:Revenue" contextRef="d" unitRef="eur" xsi:nil="true"/>
<ix:nonNumeric name="ext:Note" contextRef="d">hello</ix:nonNumeric></p>
</body></html>"""


@pytest.mark.skipif(not ARELLE, reason="arelle-release not installed (uv sync --extra esef)")
def test_extract_facts_end_to_end_with_arelle(tmp_path: Path) -> None:
    members = {
        "pkg/META-INF/taxonomyPackage.xml": "<x/>",
        "pkg/reports/ext.xsd": XSD,
        "pkg/reports/report.xhtml": XHTML,
    }
    path = make_zip(tmp_path / "pkg.zip", members)
    first = esef.extract_facts(path, issuer=issuer(), published_at=PUBLISHED, source_url=URL)
    second = esef.extract_facts(path, issuer=issuer(), published_at=PUBLISHED, source_url=URL)
    assert sha256_hex(first) == sha256_hex(second)
    doc = json.loads(first)
    assert doc["report_entry"] == "pkg/reports/report.xhtml"
    assert doc["package_sha256"] == sha256_hex(path.read_bytes())
    assert doc["fiscal_year_end"] == "2025-12-31"
    assert doc["excluded"] == {"dimensional": 0, "non_numeric": 1, "nil": 1, "non_monetary": 0}
    by_concept = {f["concept"]: f for f in doc["facts"]}
    assert by_concept["Revenue"]["value"] == "84199000000"
    assert by_concept["Revenue"]["locator"] == "id:f1"
    assert by_concept["Revenue"]["period_start"] == "2025-01-01"
    assert by_concept["Cash"]["value"] == "-5000000"
    assert by_concept["Cash"]["period_start"] is None
    assert by_concept["Cash"]["locator"].startswith("idx:")
    assert by_concept["Cash"]["unit"] == "EUR"
    wrong = issuer(lei="5299000000000000AA00")
    with pytest.raises(EsefExtractionError, match="LEI"):
        esef.extract_facts(path, issuer=wrong, published_at=PUBLISHED, source_url=URL)
