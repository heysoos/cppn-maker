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
