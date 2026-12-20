"""Stage `redes` on a synthetic bundle (invented people and accounts): matching, accounts, report, collector, idempotence."""
from __future__ import annotations

import io
import json
import ssl
import urllib.error
from email.message import Message
from pathlib import Path

import pytest

from pipeline.csvio import read_csv, write_csv
from pipeline.redes import collect, run as redes

CANAL = "UC" + "a" * 22


def _cuenta(red: str, usuario: str, rango: str = "normal", vigente: bool = True) -> dict[str, object]:
    return {"red": red, "usuario": usuario, "rango": rango, "vigente": vigente}


def _item(qid: str, nombres: list[str], nacimientos: list[str], diputado: bool = True, cuentas: list[dict[str, object]] | None = None) -> dict[str, object]:
    return {"wikidata_id": qid, "nombres": nombres, "nacimientos": nacimientos, "diputado_nacional": diputado,
            "cuentas": [_cuenta("x", f"cuenta_{qid}")] if cuentas is None else cuentas}


@pytest.mark.parametrize(("nombres", "esperado"), [
    (["Ana Prueba"], True), (["ANA MARÍA PRUEBA"], True), (["Ana María Prueba Inventada"], True), (["Otra", "Ana Prueba"], True),
    (["Prueba"], False), (["Ana María"], False), (["Ana Inventada"], False), (["Ana Prueba Inventada"], False), ([], False)])
def test_same_name(nombres: list[str], esperado: bool) -> None:
    assert redes.same_name("PRUEBA, ANA MARIA", "PRUEBA", nombres) is esperado


@pytest.mark.parametrize(("nacimiento", "fechas", "diputado", "esperada"), [
    ("1980-02-03", ["1980-02-03"], False, 1), ("1980-02-03", ["1975-01-01", "1980-02-03"], True, 1),
    ("1980-02-03", [], True, 2), ("", [], True, 2), ("1980-02-03", [], False, None),
    ("1980-02-03", ["1980-02-13"], True, 3), ("1980-02-03", ["1981-02-03"], True, 3), ("1980-02-03", ["1980-02-13"], False, None),
    ("1980-02-03", ["1981-02-13"], True, None), ("", ["1980-02-03"], True, None)])
def test_regla(nacimiento: str, fechas: list[str], diputado: bool, esperada: int | None) -> None:
    assert redes.regla(nacimiento, _item("Q1", [], fechas, diputado)) == esperada


@pytest.mark.parametrize(("red", "usuario", "valido"), [
    ("x", "cuenta_1", True), ("x", "a" * 16, False), ("x", "con.punto", False), ("x", "ñandú", False),
    ("instagram", "cuenta.inventada_1", True), ("instagram", "a..b", False), ("instagram", "termina.", False), ("instagram", "../p", False),
    ("facebook", "cuenta.inventada", True), ("facebook", "100012345678901", True), ("facebook", "profile.php?id=1", False),
    ("tiktok", "cuenta.1", True), ("tiktok", "@cuenta", False), ("youtube", CANAL, True), ("youtube", "@inventada", True),
    ("youtube", "inventada", False), ("linkedin", "ana-prueba-1a2b", True), ("linkedin", "in/ana", False),
    ("x", "cuenta\n", False), ("x", "javascript:alert(1)", False), ("mastodon", "cuenta", False)])
def test_user_names_are_validated(red: str, usuario: str, valido: bool) -> None:
    publicables, descartes = redes.cuentas_publicables([_cuenta(red, usuario)])
    assert (publicables == {red: usuario}) is valido
    assert bool(descartes) is not valido


@pytest.mark.parametrize(("cuentas", "publicada", "descartes"), [
    ([_cuenta("x", "vieja", "deprecated"), _cuenta("x", "nueva")], {"x": "nueva"}, 1),
    ([_cuenta("x", "vieja", vigente=False)], {}, 1),
    ([_cuenta("x", "una"), _cuenta("x", "otra", "preferred")], {"x": "otra"}, 0),
    ([_cuenta("x", "Cuenta"), _cuenta("x", "cuenta")], {"x": "Cuenta"}, 0),
    ([_cuenta("x", "una"), _cuenta("x", "otra"), _cuenta("instagram", "una")], {"instagram": "una"}, 1),
    ([_cuenta("x", "no vale"), _cuenta("x", "vale")], {"x": "vale"}, 1),
    ([_cuenta("youtube", "@inventada"), _cuenta("youtube", CANAL)], {"youtube": CANAL}, 0)])
def test_one_account_per_network(cuentas: list[dict[str, object]], publicada: dict[str, str], descartes: int) -> None:
    for orden in (cuentas, cuentas[::-1]):
        obtenida, fuera = redes.cuentas_publicables(orden)
        assert obtenida == publicada and len(fuera) == descartes


@pytest.fixture
def setup(tmp_path: Path) -> dict[str, Path]:
    norm = tmp_path / "normalized"
    personas = [("P1", "PRUEBA", "ANA MARÍA", "1980-02-03"), ("P2", "FICTICIO", "JUAN", "1970-05-06"), ("P3", "INVENTADO", "EVA", "1960-07-08"),
                ("P4", "REPETIDO", "LUIS", "1950-01-01"), ("P5", "MELLIZO", "PEDRO", "1990-09-09"), ("P6", "MELLIZO", "PEDRO PABLO", "1990-09-09"),
                ("P7", "DISTINTO", "LEO", "1985-04-04"), ("P8", "EXDIPUTADO", "RITA", "")]
    write_csv(norm / "personas.csv", ["persona_id", "apellido", "nombre", "nombre_completo"],
              [{"persona_id": p, "apellido": a, "nombre": n, "nombre_completo": f"{a}, {n}"} for p, a, n, _ in personas])
    write_csv(norm / "persona_fichas.csv", ["persona_id", "nacimiento"],
              [{"persona_id": p, "nacimiento": f} for p, _, _, f in personas if p != "P8"])
    bundle = {"source": "https://example.org", "endpoint": "https://example.org/sparql", "fetched": "2026-12-20T01:30:00+00:00", "version": 1, "personas": [
        _item("Q1", ["Ana Prueba"], ["1980-02-03"], False, [_cuenta("instagram", "ana.prueba"), _cuenta("x", "ana_prueba"), _cuenta("x", "no vale")]),
        _item("Q10", ["Ana Prueba"], []),                                  # worse rule than Q1: ignored
        _item("Q2", ["Juan Ficticio"], []), _item("Q3", ["Eva Inventado"], ["1960-07-09"]),
        _item("Q4", ["Luis Repetido"], []), _item("Q40", ["Luis Repetido"], []),
        _item("Q5", ["Pedro Mellizo"], ["1990-09-09"]), _item("Q7", ["Leo Distinto"], ["1940-12-31"]),
        _item("Q8", ["Rita Exdiputado"], [])]}
    (tmp_path / "bundle.json").write_text(json.dumps(bundle), encoding="utf-8")
    return {"bundle": tmp_path / "bundle.json", "raw": tmp_path / "raw", "norm": norm}


def _run(p: dict[str, Path]) -> dict[str, int]:
    return redes.run_redes(p["bundle"], p["raw"], p["norm"])


def test_table(setup: dict[str, Path]) -> None:
    assert _run(setup) == {"persona_redes": 4}
    assert [tuple(row.values()) for row in read_csv(setup["norm"] / "persona_redes.csv")] == [
        ("P1", "x", "ana_prueba", "Q1", "2026-12-19"), ("P1", "instagram", "ana.prueba", "Q1", "2026-12-19"),
        ("P2", "x", "cuenta_Q2", "Q2", "2026-12-19"), ("P3", "x", "cuenta_Q3", "Q3", "2026-12-19")]


def test_everything_left_out_is_reported(setup: dict[str, Path]) -> None:
    _run(setup)
    report = (setup["norm"] / "_redes_report.md").read_text(encoding="utf-8")
    for text in ("vinculados a un ítem de Wikidata: **3**", "nacimiento exacto: 1", "con alguna red: **3**", "`P3` INVENTADO, EVA: `Q3` (1960-07-09)",
                 "`P4` REPETIDO, LUIS (1950-01-01): 2 candidatos con la misma regla", "`Q5`: corresponde a varias personas (`P5`, `P6`)",
                 "`P7` DISTINTO, LEO (1985-04-04): el nacimiento no coincide", "x 'no vale': usuario con forma inválida"):
        assert text in report, text
    assert "P8" not in report


def test_raw_copy_and_rerun_are_identical(setup: dict[str, Path]) -> None:
    _run(setup)
    files = [*setup["raw"].iterdir(), *setup["norm"].iterdir()]
    before = {path: path.read_bytes() for path in files}
    assert before[setup["raw"] / "redes.json"] == setup["bundle"].read_bytes()
    assert json.loads(before[setup["raw"] / "manifest.json"])["personas"] == 9
    _run(setup)
    assert {path: path.read_bytes() for path in files} == before


def test_stage_is_skipped_without_the_bundle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    from pipeline import __main__ as cli, paths

    monkeypatch.setattr(paths, "REDES_BUNDLE_PATH", tmp_path / "no-esta.json")
    cli.STAGES["redes"]()
    assert "redes: skipped" in capsys.readouterr().out
    order = cli.PIPELINES["all"]
    assert order.index("fichas") < order.index("redes") < order.index("caveats")


def test_caveats_section(setup: dict[str, Path]) -> None:
    from pipeline.analytics.caveats import redes_section

    assert any("no están generadas" in line for line in redes_section(setup["norm"]))
    _run(setup)
    text = "\n".join(redes_section(setup["norm"]))
    assert "2026-12-19" in text and "**3** de los 7" in text and "no es una fuente oficial" in text


def test_gather_merges_the_query_rows() -> None:
    def query(sparql: str) -> list[dict[str, str]]:
        uri = "http://www.wikidata.org/entity/"
        if "wdt:P27" in sparql:
            assert '"1980-02-03T00:00:00Z"' in sparql and "roto" not in sparql
            return [{"x": uri + "Q9"}, {"x": uri + "Q10"}]
        if "DISTINCT" in sparql:
            return [{"x": uri + "Q10"}]
        if "altLabel" in sparql:
            return [{"x": uri + "Q10", "n": "Ana Prueba"}]
        if "timeValue" in sparql:
            return [{"x": uri + "Q10", "d": "1980-02-03T00:00:00Z"}]
        rango = "http://wikiba.se/ontology#"
        return [{"x": uri + "Q10", "prop": "P11245", "u": "inventada", "rango": rango + "NormalRank"},
                {"x": uri + "Q10", "prop": "P2002", "u": "vieja", "rango": rango + "DeprecatedRank", "fin": "2020-01-01T00:00:00Z"}]

    assert collect.gather(query, ["1980-02-03", "roto"]) == [
        {"wikidata_id": "Q9", "nombres": [], "nacimientos": [], "diputado_nacional": False, "cuentas": []},
        {"wikidata_id": "Q10", "nombres": ["Ana Prueba"], "nacimientos": ["1980-02-03"], "diputado_nacional": True,
         "cuentas": [_cuenta("x", "vieja", "deprecated", False), _cuenta("youtube", "@inventada")]}]


def test_sparql_waits_what_the_server_asks(monkeypatch: pytest.MonkeyPatch) -> None:
    waits: list[float] = []
    headers = Message()
    headers["Retry-After"] = "7"
    answers = [urllib.error.HTTPError("https://example.org", 429, "slow down", headers, None),
               io.BytesIO(b'{"results": {"bindings": [{"x": {"value": "1"}}]}}')]

    def urlopen(*_: object, **__: object) -> io.BytesIO:
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(collect.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(collect.time, "sleep", waits.append)
    assert collect.sparql("SELECT", ssl.create_default_context()) == [{"x": "1"}]
    assert waits == [7, collect.PAUSE_S]
