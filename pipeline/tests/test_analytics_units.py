"""Unit tests of stage `analytics`: every formula on hand-made fixtures, and a tiny end-to-end run."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from pipeline.analytics import formulas as f
from pipeline.analytics.join_speeches import join_speeches
from pipeline.analytics.run import SPECS, build, run_analytics
from pipeline.csvio import read_csv, write_csv


def test_rice_and_agreement_index() -> None:
    assert f.rice([10, 5, 0, 3], [0, 5, 4, 1]).tolist() == [1.0, 0.0, 1.0, 0.5]
    assert np.isnan(f.rice([0], [0])[0])
    index = f.agreement_index([9, 3, 4, 0], [0, 3, 2, 0], [0, 3, 2, 0])
    assert index[:3].tolist() == [1.0, 0.0, 0.25] and np.isnan(index[3])
    assert f.agreement_index([6], [2], [0])[0] == pytest.approx((6 - 0.5 * 2) / 8)


def test_majority_position_needs_a_strict_majority() -> None:
    position = f.majority_position([3, 2, 1, 0, 0], [1, 2, 1, 0, 0], [0, 0, 3, 5, 0])
    assert position.tolist() == [f.A, -1, f.ABST, f.ABST, -1]


def test_near_unanimous_threshold() -> None:
    assert f.near_unanimous([95, 90, 50, 0, 0], [5, 10, 50, 0, 7]).tolist() == [True, False, False, True, True]


def test_pair_agreement_counts_only_votes_both_cast() -> None:
    codes = np.array([[0, 0, 1, 2, 3, -1],      # A A N Abst ausente sin fila
                      [0, 1, 1, 2, 0, 0],
                      [3, 3, 3, 3, 3, 3]])
    comparables, coincidencias = f.pair_agreement(codes)
    assert comparables.tolist() == [[4, 4, 0], [4, 6, 0], [0, 0, 0]]
    assert coincidencias.tolist() == [[4, 3, 0], [3, 6, 0], [0, 0, 0]]
    assert (comparables == comparables.T).all() and (coincidencias <= comparables).all()


def test_embedding_separates_two_camps_and_orientation_is_fixed() -> None:
    camp_a = np.tile([0, 1, 0, 1, 0, 0], (4, 1))
    camp_b = np.tile([1, 0, 1, 0, 1, 0], (4, 1))
    codes = np.vstack([camp_a, camp_b]).astype(np.int8)
    codes[0, 0] = f.AUSENTE                                  # a missing vote is imputed, not a position
    scores, variance = f.embed(codes)
    assert scores.shape == (8, 2) and variance[0] > 0.9 and variance.sum() <= 1 + 1e-9
    assert np.sign(scores[:4, 0]).tolist() == [np.sign(scores[1, 0])] * 4 != np.sign(scores[4:, 0]).tolist()
    anchor = np.array([False] * 4 + [True] * 4)
    oriented = f.orient(scores, (anchor, None))
    assert oriented[4:, 0].mean() > 0 > oriented[:4, 0].mean() and oriented[0, 1] >= 0
    assert np.allclose(f.orient(-scores, (anchor, None))[:, 0], oriented[:, 0])
    assert np.isnan(f.embed(np.zeros((2, 5), dtype=np.int8))[0]).all()


# --- tiny end-to-end ---------------------------------------------------------------------------------

VOTACION_COLUMNS = ["votacion_id", "periodo", "reunion_no", "reunion_id", "fecha_hora", "anio", "tipo", "resultado", "presentes", "ausentes",
                    "afirmativos", "negativos", "abstenciones", "tipo_mayoria", "base_mayoria", "fase"]
VOTO_COLUMNS = ["votacion_id", "orden", "persona_id", "bloque_id", "distrito_id", "valor", "es_placeholder"]
#          persona → votes in votaciones 1..4 (bloc X: p1 p2 p3; bloc Y: p4 p5)
PATTERN = {"p1": "AAAN", "p2": "AANN", "p3": "ANAN", "p4": "NNNA", "p5": "NNXA"}
LETTER = {"A": "AFIRMATIVO", "N": "NEGATIVO", "X": "AUSENTE", "S": "ABSTENCION"}


def _fixture(directory: Path) -> None:
    results = ["AFIRMATIVO", "NEGATIVO", "AFIRMATIVO", "NEGATIVO"]
    write_csv(directory / "votaciones.csv", VOTACION_COLUMNS, [
        {"votacion_id": i + 1, "periodo": 140, "reunion_no": 1 + i // 2, "reunion_id": "", "fecha_hora": f"2022-0{i + 1}-01T1{i}:00:00",
         "anio": 2022, "tipo": "NOMINAL", "resultado": results[i], "presentes": 5 - (i == 2), "ausentes": int(i == 2),
         "afirmativos": sum(p[i] == "A" for p in PATTERN.values()), "negativos": sum(p[i] == "N" for p in PATTERN.values()), "abstenciones": 0,
         "tipo_mayoria": "Más de la mitad", "base_mayoria": "Votos Emitidos", "fase": "GENERAL" if i < 2 else "PARTICULAR"} for i in range(4)])
    votos = [{"votacion_id": i + 1, "orden": n + 1, "persona_id": pid, "bloque_id": "x" if pid in ("p1", "p2", "p3") else "y",
              "distrito_id": "AR-B", "valor": LETTER[pattern[i]], "es_placeholder": False}
             for i in range(4) for n, (pid, pattern) in enumerate(PATTERN.items())]
    votos.append({"votacion_id": 1, "orden": 6, "persona_id": "", "bloque_id": "", "distrito_id": "AR-B", "valor": "AUSENTE", "es_placeholder": True})
    write_csv(directory / "votos.csv", VOTO_COLUMNS, votos)
    write_csv(directory / "personas.csv", ["persona_id", "nombre_completo", "origen"],
              [{"persona_id": pid, "nombre_completo": pid, "origen": "DERIVADA" if pid == "p5" else "OFICIAL"} for pid in PATTERN])
    write_csv(directory / "bloques.csv", ["bloque_id", "nombre"], [{"bloque_id": "x", "nombre": "X"}, {"bloque_id": "y", "nombre": "Y"}])
    write_csv(_gobiernos(directory), ["gobierno_id", "presidencia", "desde", "hasta", "bloque_id", "justificacion"],
              [{"gobierno_id": "g", "presidencia": "G", "desde": "2020-01-01", "hasta": "", "bloque_id": "x", "justificacion": "fixture"}])


def _gobiernos(directory: Path) -> Path:
    return directory / "gobiernos_curados.csv"


def _records(columns: dict) -> list[dict]:
    return [dict(zip(columns, values)) for values in zip(*(list(columns[name]) for name in columns))]


def test_end_to_end_on_a_hand_made_chamber(tmp_path: Path) -> None:
    _fixture(tmp_path)
    tables = build(tmp_path, _gobiernos(tmp_path))

    cohesion = {(r["votacion_id"], r["bloque_id"]): r for r in _records(tables["cohesion_bloque_votacion"])}
    assert (cohesion[(1, "x")]["afirmativos"], cohesion[(1, "x")]["posicion_mayoritaria"], cohesion[(1, "x")]["rice"]) == (3, "AFIRMATIVO", 1.0)
    assert (cohesion[(2, "x")]["afirmativos"], cohesion[(2, "x")]["negativos"], cohesion[(2, "x")]["posicion_mayoritaria"]) == (2, 1, "AFIRMATIVO")
    assert cohesion[(2, "x")]["rice"] == pytest.approx(1 / 3) and cohesion[(2, "x")]["acuerdo_3"] == pytest.approx(0.5)
    assert (cohesion[(3, "y")]["ausentes"], cohesion[(3, "y")]["votantes"], cohesion[(3, "y")]["posicion_mayoritaria"]) == (1, 1, "NEGATIVO")

    people = {r["persona_id"]: r for r in _records(tables["persona_stats_anual"])}
    assert set(people) == set(PATTERN)                                         # the placeholder row is ignored
    p3, p5, p1 = people["p3"], people["p5"], people["p1"]
    assert (p3["votaciones_posibles"], p3["afirmativos"], p3["negativos"], p3["votos_evaluables"], p3["rebeldias"]) == (4, 2, 2, 4, 1)
    assert p3["lealtad_bloque"] == pytest.approx(0.75) and p1["lealtad_bloque"] == 1.0 and p1["bloque_id"] == "x"
    assert (p5["ausentes"], p5["presentismo"], p5["votos_evaluables"]) == (1, 0.75, 0)       # bloc y never has 3 voters
    assert np.isnan(p5["lealtad_bloque"]) and p5["intervenciones"] is None

    blocs = {r["bloque_id"]: r for r in _records(tables["bloque_stats_anual"])}
    assert (blocs["x"]["miembros"], blocs["x"]["votaciones"], blocs["x"]["votaciones_divididas"]) == (3, 4, 4)
    assert (blocs["x"]["miembros_max_simultaneos"], blocs["y"]["miembros_max_simultaneos"]) == (3, 2)
    assert blocs["x"]["cohesion_rice_media"] == pytest.approx((3 + 1 + 1 + 3) / 12)
    assert blocs["x"]["tasa_exito"] == pytest.approx(3 / 4)                   # x: A A A N vs results A N A N
    assert blocs["y"]["tasa_exito"] == pytest.approx(1 / 4) and blocs["y"]["presentismo"] == pytest.approx(7 / 8)

    coverage = _records(tables["cobertura_anual"])[0]
    assert (coverage["votaciones"], coverage["votos"], coverage["personas"], coverage["bloques"]) == (4, 20, 5, 2)
    assert (coverage["pct_identidad_oficial"], coverage["pct_identidad_derivada"], coverage["pct_sin_identidad"]) == (80.0, 20.0, 0.0)

    reuniones = _records(tables["reunion_stats"])
    assert [(r["reunion_no"], r["votaciones"], r["presentes_min"], r["presentes_max"]) for r in reuniones] == [(1, 2, 5, 5), (2, 2, 4, 5)]
    assert reuniones[1]["ausentes_mediana"] == 0.5 and reuniones[0]["duracion_min"] == 31 * 24 * 60 + 60

    dynamics = _records(tables["votacion_dinamica"])
    assert [(r["tipo"], r["linea_gobierno"], r["posicion_oposicion"], r["votos_para_cambiar"]) for r in dynamics] == [
        ("GOBIERNO_VS_OPOSICION", "AFIRMATIVO", "NEGATIVO", 1), ("TRANSVERSAL", "AFIRMATIVO", "NEGATIVO", 1),
        ("TRANSVERSAL", "AFIRMATIVO", "NEGATIVO", 1), ("GOBIERNO_VS_OPOSICION", "NEGATIVO", "AFIRMATIVO", 1)]
    support = {(r["bloque_id"], r["alcance"]): r for r in _records(tables["bloque_apoyo_anual"])}
    y = support[("y", "TODAS")]
    assert (y["votaciones"], y["con"], y["contra"], y["ausentes"], support[("y", "FONDO")]["votaciones"]) == (4, 0, 7, 1, 2)

    assert len(tables["similitud_personas"]["anio"]) == 0                     # nobody shares 10 votes
    assert len(tables["persona_coords"]["anio"]) == 0                         # nobody cast 20 votes


def test_a_government_whose_bloc_does_not_exist_stops_the_stage(tmp_path: Path) -> None:
    _fixture(tmp_path)
    with pytest.raises(ValueError, match="la-libertad-avanza"):
        build(tmp_path)                                                       # the real gobiernos.csv against blocs x and y


def test_writer_and_speeches_join(tmp_path: Path) -> None:
    _fixture(tmp_path)
    counts = run_analytics(tmp_path, tmp_path, _gobiernos(tmp_path))
    assert counts["persona_stats_anual"] == 5 and set(counts) == set(SPECS)
    stats = read_csv(tmp_path / "persona_stats_anual.csv")
    assert list(stats[0]) == list(SPECS["persona_stats_anual"].columns)
    assert next(r for r in stats if r["persona_id"] == "p5")["lealtad_bloque"] == ""
    assert read_csv(tmp_path / "votacion_dinamica.csv")[0]["ausencias_alcanzaban"] == "false"
    assert join_speeches(tmp_path) is None                                    # no intervenciones.csv yet
    write_csv(tmp_path / "intervenciones.csv", ["persona_id", "fecha", "palabras", "rol"], [
        {"persona_id": "p1", "fecha": "2022-03-01", "palabras": 100, "rol": "DIPUTADO"},
        {"persona_id": "p1", "fecha": "2022-04-01", "palabras": 50, "rol": "DIPUTADO"},
        {"persona_id": "p1", "fecha": "2022-04-01", "palabras": 999, "rol": "PRESIDENTE"},
        {"persona_id": "", "fecha": "2022-04-01", "palabras": 7, "rol": "DIPUTADO"}])
    write_csv(tmp_path / "reuniones.csv", ["reunion_id", "inicio"], [{"reunion_id": "R1", "inicio": "2022-03-01T10:00:00"},
                                                                    {"reunion_id": "R2", "inicio": "2022-04-01T10:00:00"}])
    write_csv(tmp_path / "asistencia.csv", ["reunion_id", "persona_id", "estado"], [
        {"reunion_id": "R1", "persona_id": "p1", "estado": "PRESENTE"}, {"reunion_id": "R2", "persona_id": "p1", "estado": "AUSENTE_CON_AVISO"},
        {"reunion_id": "R1", "persona_id": "p2", "estado": "PRESENTE"}, {"reunion_id": "R1", "persona_id": "", "estado": "PRESENTE"}])
    assert join_speeches(tmp_path) == {"persona_stats_anual_con_discursos": 5, "persona_stats_anual_con_asistencia": 2, "cobertura_anual": 1}
    joined = {r["persona_id"]: r for r in read_csv(tmp_path / "persona_stats_anual.csv")}
    assert (joined["p1"]["intervenciones"], joined["p1"]["palabras"]) == ("2", "150")
    assert (joined["p1"]["sesiones_posibles"], joined["p1"]["sesiones_presente"], joined["p1"]["asistencia_sesiones"]) == ("2", "1", "0.5")
    assert (joined["p2"]["intervenciones"], joined["p2"]["asistencia_sesiones"], joined["p3"]["sesiones_posibles"]) == ("0", "1.0", "")
    assert joined["p1"]["presentismo"] == "1.0"                               # vote-based attendance is untouched
    assert read_csv(tmp_path / "cobertura_anual.csv")[0]["intervenciones"] == "3"
