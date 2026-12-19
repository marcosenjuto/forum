"""Stage `fotos` on a synthetic bundle: unpack, placeholder detection, code choice, outputs."""
import base64
import csv
import io
import json
from pathlib import Path

import pytest

PIL = pytest.importorskip("PIL")
from PIL import Image  # noqa: E402

from pipeline.fotos import run as fotos  # noqa: E402


def _jpeg(color: tuple[int, int, int]) -> str:
    out = io.BytesIO()
    Image.new("RGB", (200, 200), color).save(out, format="JPEG")
    return base64.b64encode(out.getvalue()).decode()


def _csv(path: Path, rows: list[dict[str, str]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


@pytest.fixture
def setup(tmp_path: Path) -> dict[str, Path]:
    gray = _jpeg((128, 128, 128))
    bundle = {"source": "https://votaciones.hcdn.gob.ar", "endpoint": "/assets/diputados/{foto_code}",
              "fetched": "2026-12-18T00:00:00Z", "version": 1, "fotos": {
                  "A1": {"status": 200, "type": "image/jpeg", "b64": _jpeg((200, 0, 0))},
                  "A2": {"status": 200, "type": "image/jpeg", "b64": _jpeg((0, 200, 0))},
                  "A3": {"status": 404, "type": "text/html", "b64": None},
                  "G1": {"status": 200, "type": "image/jpeg", "b64": gray},
                  "G2": {"status": 200, "type": "image/jpeg", "b64": gray},
                  "G3": {"status": 200, "type": "image/jpeg", "b64": gray}}}
    (tmp_path / "bundle.json").write_text(json.dumps(bundle), encoding="utf-8")
    norm = tmp_path / "normalized"
    norm.mkdir()
    # P1 has two codes: A2 is the one in the latest vote. P2 only has a 404, P3 only the placeholder.
    _csv(norm / "persona_codigos.csv", [{"persona_id": "P1", "foto_code": "A1"}, {"persona_id": "P1", "foto_code": "A2"},
                                        {"persona_id": "P2", "foto_code": "A3"}, {"persona_id": "P3", "foto_code": "G1"}])
    _csv(norm / "votaciones.csv", [{"votacion_id": "1", "fecha_hora": "2010-01-01T10:00:00"},
                                   {"votacion_id": "2", "fecha_hora": "2024-01-01T10:00:00"}])
    _csv(norm / "votos.csv", [{"votacion_id": "1", "foto_code": "A1"}, {"votacion_id": "2", "foto_code": "A2"},
                              {"votacion_id": "2", "foto_code": ""}])
    out = tmp_path / "public" / "fotos"
    (out / "s").mkdir(parents=True)
    (out / "STALE.webp").write_bytes(b"x")
    (out / "s" / "STALE.webp").write_bytes(b"x")
    return {"bundle": tmp_path / "bundle.json", "raw": tmp_path / "raw", "norm": norm, "out": out}


def _run(p: dict[str, Path]) -> dict[str, int]:
    return fotos.run_fotos(p["bundle"], p["raw"], p["norm"], p["out"])


def test_outputs(setup: dict[str, Path]) -> None:
    stats = _run(setup)
    assert stats["codes_requested"] == 6 and stats["codes_with_image"] == 5 and stats["codes_placeholder"] == 3
    assert stats["personas_with_photo"] == 1 and stats["files_removed"] == 2
    assert json.loads((setup["out"] / "index.json").read_text()) == ["P1"]
    with Image.open(setup["out"] / "P1.webp") as big, Image.open(setup["out"] / "s" / "P1.webp") as small:
        assert big.format == "WEBP" and big.size == (192, 192) and small.size == (64, 64)
        assert big.convert("RGB").getpixel((96, 96))[1] > 150     # green: A2, the code of the latest vote
    manifest = json.loads((setup["raw"] / "manifest.json").read_text(encoding="utf-8"))
    assert [f["foto_code"] for f in manifest["fotos"]] == ["A1", "A2", "A3", "G1", "G2", "G3"]
    assert (setup["raw"] / "A1.jpg").exists() and not (setup["raw"] / "A3.jpg").exists()
    report = (setup["norm"] / "_fotos_report.md").read_text(encoding="utf-8")
    assert "`A3` (404)" in report and "`P2`" in report and "`P3`" in report


def test_rerun_rewrites_nothing(setup: dict[str, Path]) -> None:
    _run(setup)
    before = {p: p.read_bytes() for p in setup["out"].rglob("*") if p.is_file()}
    stats = _run(setup)
    assert stats["files_written"] == 0 and stats["files_removed"] == 0
    assert {p: p.read_bytes() for p in setup["out"].rglob("*") if p.is_file()} == before


def test_choose_codes_tie_breaks_on_code() -> None:
    rows = [{"persona_id": "P", "foto_code": "A1"}, {"persona_id": "P", "foto_code": "A9"}]
    assert fotos.choose_codes(rows, {"A1", "A9"}, {}) == {"P": "A9"}
    assert fotos.choose_codes(rows, {"A1"}, {}) == {"P": "A1"}
