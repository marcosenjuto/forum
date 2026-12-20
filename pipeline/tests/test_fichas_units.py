"""Stage `fichas` on a synthetic bundle (invented people): matching, posts, order, report, idempotence."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from pipeline.csvio import read_csv, write_csv
from pipeline.fichas import run as fichas


def _ficha(slug: str, nombre: str, distrito: str = "SALTA", **extra: object) -> dict[str, object]:
    return {"slug": slug, "nombre": nombre, "distrito": distrito, "bloque": "BLOQUE DE PRUEBA", "inicio": "2025-12-10", "fin": "2029-12-09",
            "nacimiento": "1980-02-03", "profesion": "docente", "email": f"{slug}@example.org", "comisiones": [], **extra}


@pytest.fixture
def setup(tmp_path: Path) -> dict[str, Path]:
    norm = tmp_path / "normalized"
    personas = [("P1", "PRUEBA", "ANA MARÍA"), ("P2", "FICTICIO", "JUAN"), ("P3", "INVENTADO", "EVA"), ("P4", "AUSENTE", "LUZ")]
    write_csv(norm / "personas.csv", ["persona_id", "apellido", "nombre", "nombre_completo"],
              [{"persona_id": p, "apellido": a, "nombre": n, "nombre_completo": f"{a}, {n}"} for p, a, n in personas])
    write_csv(norm / "mandatos.csv", ["mandato_id", "persona_id", "distrito_id", "desde", "hasta"],
              [{"mandato_id": f"M{p}", "persona_id": p, "distrito_id": "AR-A", "desde": "2025-12-10", "hasta": "2029-12-09"} for p, _, _ in personas])
    catalogo = tmp_path / "comisiones.csv"
    write_csv(catalogo, ["ID", "NOMBRE"], [{"ID": "C1", "NOMBRE": "EDUCACIÓN"}, {"ID": "C2", "NOMBRE": "CULTURA"},
                                           {"ID": "C3", "NOMBRE": "REPETIDA"}, {"ID": "C4", "NOMBRE": "REPETIDA"}])
    bundle = {"source": "https://example.org", "endpoint": "/diputados/{slug}/", "fetched": "2026-12-20T01:30:00.000Z", "version": 1, "fichas": [
        _ficha("aprueba", "Prueba, Ana María", comisiones=[
            {"comision": "TURISMO", "cargo": "VOCAL"}, {"comision": "CULTURA", "cargo": "VOCAL"},
            {"comision": "REPETIDA", "cargo": "SECRETARIO 2ª"}, {"comision": "EDUCACION", "cargo": "PRESIDENTA"},
            {"comision": "DEPORTES", "cargo": "ASESORA"}, {"comision": "", "cargo": "VOCAL"}]),
        _ficha("jficticio", "Ficticio, Juan", profesion=None, nacimiento="ayer", email="sin arroba"),
        _ficha("einventado", "Inventado, Eva"), _ficha("einventado2", "Inventado, Eva"),
        _ficha("nadie", "Nadie, Conocido")]}
    (tmp_path / "bundle.json").write_text(json.dumps(bundle), encoding="utf-8")
    return {"bundle": tmp_path / "bundle.json", "raw": tmp_path / "raw", "norm": norm, "catalogo": catalogo}


def _run(p: dict[str, Path]) -> dict[str, int]:
    return fichas.run_fichas(p["bundle"], p["raw"], p["norm"], p["catalogo"])


@pytest.mark.parametrize(("printed", "cargo", "rango"), [
    ("PRESIDENTA", "Presidencia", (0, 0)), ("PRESIDENTE", "Presidencia", (0, 0)), ("VICEPRESIDENTE 1ª", "Vicepresidencia 1ª", (1, 1)),
    ("SECRETARIO 2ª", "Secretaría 2ª", (2, 2)), ("VOCAL", "Vocal", (3, 0)), ("ASESORA", "ASESORA", (4, 0))])
def test_parse_cargo(printed: str, cargo: str, rango: tuple[int, int]) -> None:
    assert fichas.parse_cargo(printed) == (cargo, rango)


def test_snapshot_is_the_buenos_aires_date() -> None:
    assert fichas.fecha_local("2026-12-20T01:30:00.000Z") == "2026-12-19"
    assert fichas.fecha_local("2026-12-20T03:00:00.000Z") == "2026-12-20"


def test_tables(setup: dict[str, Path]) -> None:
    assert _run(setup) == {"persona_fichas": 2, "persona_comisiones": 5}
    assert read_csv(setup["norm"] / "persona_fichas.csv") == [
        {"persona_id": "P1", "slug": "aprueba", "profesion": "docente", "nacimiento": "1980-02-03", "email": "aprueba@example.org", "fecha_snapshot": "2026-12-19"},
        {"persona_id": "P2", "slug": "jficticio", "profesion": "", "nacimiento": "", "email": "", "fecha_snapshot": "2026-12-19"}]
    rows = read_csv(setup["norm"] / "persona_comisiones.csv")
    # By rank of the post, then by name; an id shared by two catalogue rows is not chosen.
    assert [(r["orden"], r["comision"], r["comision_id"], r["cargo"]) for r in rows] == [
        ("1", "EDUCACION", "C1", "Presidencia"), ("2", "REPETIDA", "", "Secretaría 2ª"), ("3", "CULTURA", "C2", "Vocal"),
        ("4", "TURISMO", "", "Vocal"), ("5", "DEPORTES", "", "ASESORA")]


def test_everything_left_out_is_reported(setup: dict[str, Path]) -> None:
    _run(setup)
    report = (setup["norm"] / "_fichas_report.md").read_text(encoding="utf-8")
    for text in ("`nadie` Nadie, Conocido (SALTA): not_found", "varias fichas para la misma persona (`einventado`, `einventado2`)",
                 "fecha de nacimiento ilegible ('ayer')", "email ilegible ('sin arroba')", "comisión incompleta ('', 'VOCAL')",
                 "`P3` INVENTADO, EVA", "`P4` AUSENTE, LUZ", "TURISMO (1)", "REPETIDA (1)", "ASESORA (1)"):
        assert text in report, text


def test_raw_copy_and_rerun_are_identical(setup: dict[str, Path]) -> None:
    _run(setup)
    files = [*setup["raw"].iterdir(), *setup["norm"].iterdir()]
    before = {path: path.read_bytes() for path in files}
    assert before[setup["raw"] / "fichas.json"] == setup["bundle"].read_bytes()
    assert json.loads(before[setup["raw"] / "manifest.json"])["fichas"] == 5
    _run(setup)
    assert {path: path.read_bytes() for path in files} == before


def test_stage_is_skipped_without_the_bundle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    from pipeline import __main__ as cli, paths

    monkeypatch.setattr(paths, "FICHAS_BUNDLE_PATH", tmp_path / "no-esta.json")
    cli.STAGES["fichas"]()
    assert "fichas: skipped" in capsys.readouterr().out
    order = cli.PIPELINES["all"]
    assert order.index("votes") < order.index("fichas") < order.index("caveats")


def test_caveats_section(setup: dict[str, Path]) -> None:
    from pipeline.analytics.caveats import fichas_section

    assert any("no están generadas" in line for line in fichas_section(setup["norm"]))
    _run(setup)
    text = "\n".join(fichas_section(setup["norm"]))
    assert "2026-12-19" in text and "**2** de los 4" in text and "sin historial" in text
