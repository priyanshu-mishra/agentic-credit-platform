"""Enforce ADR-001 dependency direction with a static import scan.

Handles absolute imports, relative imports (resolved against the module's package) and
``from pkg import name`` forms (recorded as ``pkg.name``).
"""

from __future__ import annotations

import ast
from importlib.util import resolve_name
from pathlib import Path

import pytest

SRC = Path(__file__).resolve().parents[2] / "src"
PKG = SRC / "aegis"
MODEL_LIBS = ("anthropic", "openai", "langchain", "langgraph", "litellm")
UPPER = ("aegis.agents", "aegis.orchestration", "aegis.api", "aegis.worker")

RULES: dict[str, tuple[str, ...]] = {
    "analytics": (*UPPER, "aegis.harness", "aegis.tools", "aegis.retrieval", *MODEL_LIBS),
    "contracts": (
        *UPPER,
        "aegis.harness",
        "aegis.data",
        "aegis.analytics",
        "aegis.tools",
        "aegis.retrieval",
        *MODEL_LIBS,
    ),
    "data": (*UPPER, "aegis.harness", "aegis.tools", *MODEL_LIBS),
}


def module_name(path: Path) -> str:
    parts = list(path.relative_to(SRC).with_suffix("").parts)
    if parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts)


def imports_of(source: str, module: str, is_package: bool) -> set[str]:
    package = module if is_package else module.rpartition(".")[0]
    names: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            names.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            base = (
                resolve_name("." * node.level + (node.module or ""), package)
                if node.level
                else (node.module or "")
            )
            names.add(base)
            names.update(f"{base}.{alias.name}" for alias in node.names if alias.name != "*")
    return names


def violations(names: set[str], banned: tuple[str, ...]) -> list[str]:
    return sorted(n for n in names for b in banned if n == b or n.startswith(b + "."))


@pytest.mark.parametrize("layer", sorted(RULES))
def test_forbidden_imports(layer: str) -> None:
    files = list((PKG / layer).rglob("*.py"))
    assert files, f"no files found for {layer}"
    found = {
        str(f.relative_to(SRC)): v
        for f in files
        if (
            v := violations(
                imports_of(f.read_text(encoding="utf-8"), module_name(f), f.name == "__init__.py"),
                RULES[layer],
            )
        )
    }
    assert not found, found


@pytest.mark.parametrize(
    "source",
    [
        "import aegis.api.app",
        "from aegis.api import app",
        "from aegis import api",
        "from ..api import app",
        "from .. import api",
        "import openai",
        "from langgraph.graph import StateGraph",
    ],
)
def test_scanner_catches_each_import_form(source: str) -> None:
    names = imports_of(source, "aegis.analytics.metrics", is_package=False)
    assert violations(names, RULES["analytics"]), source


def test_scanner_allows_permitted_imports() -> None:
    source = "from aegis.contracts.errors import ErrorResponse\nfrom decimal import Decimal"
    names = imports_of(source, "aegis.analytics.metrics", is_package=False)
    assert not violations(names, RULES["analytics"])
