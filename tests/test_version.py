import json
from pathlib import Path

import pytest

import cppn_maker
from cppn_maker.cli import main

ROOT = Path(__file__).resolve().parents[1]


def test_cli_prints_the_version(capsys):
    with pytest.raises(SystemExit) as e:
        main(["--version"])
    assert e.value.code == 0
    assert capsys.readouterr().out.strip() == f"cppn-maker {cppn_maker.__version__}"


def test_the_ui_has_the_engine_version():
    package = json.loads((ROOT / "frontend" / "package.json").read_text(encoding="utf-8"))
    assert package["version"] == cppn_maker.__version__


def test_the_readme_downloads_this_version():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert f"download/v{cppn_maker.__version__}/cppn-maker-{cppn_maker.__version__}.zip" in readme


def test_the_mcp_server_reports_this_version():
    from cppn_maker.mcp.server import Server

    reply = Server(studio=None).handle({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert reply["result"]["serverInfo"]["version"] == cppn_maker.__version__


def test_the_ui_lockfile_has_this_version():
    lock = json.loads((ROOT / "frontend" / "package-lock.json").read_text(encoding="utf-8"))
    assert lock["version"] == lock["packages"][""]["version"] == cppn_maker.__version__


def test_the_changelog_describes_this_version():
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    assert f"\n## {cppn_maker.__version__}" in changelog


# commands the UI sends that make no sense over MCP (paste needs the UI's copy)
UI_ONLY_COMMANDS = {"paste_layers"}


def test_every_command_is_in_the_mcp_reference():
    import re

    session = (ROOT / "src" / "cppn_maker" / "app" / "session.py").read_text(encoding="utf-8")
    reference = (ROOT / "docs" / "mcp.md").read_text(encoding="utf-8")
    ops = set(re.findall(r"def _op_(\w+)", session)) - UI_ONLY_COMMANDS
    assert sorted(op for op in ops if f"`{op}`" not in reference) == []
