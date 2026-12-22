"""Rules of docs/propuestas/dinamica-politica.md on hand-made votaciones: one test per rule and per tie-break."""
from __future__ import annotations

from pathlib import Path

import pytest

from pipeline.analytics import dinamica as d
from pipeline.analytics.dinamica import A, ABST, N, Acta, Bloque
from pipeline.csvio import write_csv

MITAD, MITAD_MAS_UNO, TERCIOS, CUARTOS = "Más de la mitad", "La mitad más uno", "Dos tercios", "Tres cuartos"
EMITIDOS, PRESENTES, CUERPO = "Votos Emitidos", "Legisladores Presentes", "Miembros del Cuerpo"


def bloque(bloque_id: str, a: int = 0, n: int = 0, s: int = 0, ausentes: int = 0, sin_votar: int = 0) -> Bloque:
    top = max((a, A), (n, N), (s, ABST))
    return Bloque(bloque_id, a, n, s, ausentes, sin_votar, top[1] if 2 * top[0] > a + n + s else None)


def acta(a: int, n: int, s: int = 0, ausentes: int = 0, resultado: str | None = A, tipo: str | None = MITAD,
         base: str | None = EMITIDOS, fecha: str = "2024-05-01") -> Acta:
    return Acta(fecha, resultado, a, n, s, ausentes, a + n + s, tipo, base)


def clasificar(*bloques: Bloque, oficial: str = "gob") -> str:
    total = lambda opcion: sum(b.votos(opcion) for b in bloques)
    resultado = A if total(A) > total(N) else N
    return d.clasificar(acta(total(A), total(N), total(ABST), resultado=resultado), bloques, d.linea_del_gobierno(bloques, oficial),
                        d.principal_oposicion(bloques, oficial))[0]


# --- kind of votación ---------------------------------------------------------------------------------

def test_sin_datos() -> None:
    assert d.clasificar(acta(0, 0), [], None, None) == ("SIN_DATOS", None)
    assert clasificar(bloque("gob", s=5), bloque("opo", s=5)) == "SIN_DATOS"          # nobody voted yes or no


def test_consenso_counts_abstentions_and_is_strict() -> None:
    assert clasificar(bloque("gob", 91), bloque("opo", n=9)) == "CONSENSO"
    assert clasificar(bloque("gob", 90), bloque("opo", n=10)) == "GOBIERNO_VS_OPOSICION"         # exactly 10 % is disputed
    assert clasificar(bloque("gob", 90), bloque("opo", n=5), bloque("ter", s=5)) == "GOBIERNO_VS_OPOSICION"


def test_consenso_is_measured_against_the_option_that_won() -> None:
    # votación 5793 (2025-10-09): 126 to 7, rejected because 129 of 257 were needed; the ruling bloc cast one vote
    bloques = [bloque("gob", ausentes=79), bloque("opo", 90), bloque("ter", 36, 0, 5, 40), bloque("mas", 0, 7)]
    rechazada = acta(126, 7, 5, 119, resultado=N, base=CUERPO)
    assert not d.aprueba(rechazada, 126, 7, 138)
    assert d.clasificar(rechazada, bloques, None, bloques[1])[0] == "SIN_ALINEAMIENTO"
    assert (d.votos_para_cambiar(rechazada), d.ausencias_alcanzaban(rechazada)) == (3, True)
    aprobada = acta(130, 7, 1, 119, base=CUERPO)
    assert d.clasificar(aprobada, bloques, None, bloques[1])[0] == "CONSENSO"


@pytest.mark.parametrize("resultado", ["EMPATE", None])
def test_without_a_winner_there_is_no_consensus(resultado: str | None) -> None:
    bloques = [bloque("gob", 95), bloque("opo", n=5)]
    assert d.clasificar(acta(95, 5, resultado=resultado), bloques, A, bloques[1])[0] == "GOBIERNO_VS_OPOSICION"


def test_transversal_from_15_percent_of_dissent() -> None:
    assert clasificar(bloque("gob", 50, 15), bloque("opo", n=35)) == "TRANSVERSAL"
    assert clasificar(bloque("gob", 51, 14), bloque("opo", n=35)) == "GOBIERNO_VS_OPOSICION"
    assert clasificar(bloque("gob", 50, 0, 15), bloque("opo", n=35)) == "TRANSVERSAL"            # abstaining is departing too


def test_dissent_needs_a_position_and_two_votes() -> None:
    assert (bloque("x", 5, 5).disidentes, bloque("x", 1).disidentes, bloque("x", 5, 2, 1).disidentes) == (0, 0, 3)


def test_gobierno_vs_oposicion_and_both_together() -> None:
    assert clasificar(bloque("gob", 50), bloque("opo", n=40), bloque("ter", 5)) == "GOBIERNO_VS_OPOSICION"
    assert clasificar(bloque("gob", 50), bloque("opo", 40), bloque("ter", n=20)) == "GOBIERNO_Y_OPOSICION"


@pytest.mark.parametrize("gobierno, oposicion", [
    (bloque("gob", 20, 20), bloque("opo", n=150)),                  # ruling bloc tied
    (bloque("gob", 2), bloque("opo", 0, 40)),                       # ruling bloc under three votes
    (bloque("gob", 0, 0, 40), bloque("opo", 0, 40)),                # ruling bloc abstained
    (bloque("otro", 30), bloque("opo", 0, 40)),                     # ruling bloc absent
    (bloque("gob", 50), bloque("opo", 0, 0, 40)),                   # opposition abstained
    (bloque("gob", 200), bloque("opo", 20, 20)),                    # opposition tied
])
def test_sin_alineamiento(gobierno: Bloque, oposicion: Bloque) -> None:
    assert clasificar(gobierno, oposicion, bloque("ter", 10, 0), bloque("mas", 0, 11)) == "SIN_ALINEAMIENTO"


def test_precedence_first_rule_wins() -> None:
    # under 10 % away from the winner: consensus even with government and opposition facing each other
    assert clasificar(bloque("gob", 95), bloque("opo", n=5)) == "CONSENSO"
    # 20 % of dissent: cross-party even with government and opposition facing each other, or without a line
    assert clasificar(bloque("gob", 40, 10), bloque("opo", 10, 40)) == "TRANSVERSAL"
    assert clasificar(bloque("gob", 0, 0, 3), bloque("opo", 12, 30), bloque("ter", 10, 2)) == "TRANSVERSAL"


# --- government line and main opposition ----------------------------------------------------------------

@pytest.mark.parametrize("oficial, linea", [
    (bloque("gob", 30, 2), A), (bloque("gob", 1, 9), N), (bloque("gob", 3), A), (bloque("gob", 2, ausentes=80), None),
    (bloque("gob", 15, 15), None), (bloque("gob", 4, 4, 2), None), (bloque("gob", 1, 0, 9), None), (bloque("otro", 30), None),
])
def test_government_line(oficial: Bloque, linea: str | None) -> None:
    assert d.linea_del_gobierno([bloque("opo", n=90), oficial], "gob") == linea


def test_main_opposition_has_most_seats_not_most_votes() -> None:
    bloques = [bloque("gob", 90), bloque("vota", 0, 40), bloque("falta", 0, 5, ausentes=50)]
    assert d.principal_oposicion(bloques, "gob").bloque_id == "falta"
    assert d.principal_oposicion([bloque("b", 5), bloque("a", 0, 5), bloque("gob", 9)], "gob").bloque_id == "a"   # tie
    assert d.principal_oposicion([bloque("gob", 9)], "gob") is None


def test_change_of_government_in_december() -> None:
    gobiernos = d.load_gobiernos()
    ids = [(g.gobierno_id, g.bloque_id) if (g := d.gobierno_en(gobiernos, fecha)) else None for fecha in
           ("2007-12-09", "2007-12-10", "2015-12-09", "2015-12-10", "2017-12-09", "2017-12-10", "2019-12-09", "2019-12-10",
            "2023-12-09", "2023-12-10", "2026-12-17")]
    assert ids == [None, *[("cfk-2007", "frente-para-la-victoria-pj")] * 2, *[("macri-2015", "union-pro")] * 2,
                   *[("macri-2015", "pro")] * 2, *[("fernandez-2019", "frente-de-todos")] * 2, *[("milei-2023", "la-libertad-avanza")] * 2]


@pytest.mark.parametrize("change, message", [
    ({"desde": "2015-12-11"}, "gap or overlap"), ({"desde": "2015-12-09"}, "gap or overlap"),
    ({"hasta": "2015-12-01"}, "inverted"), ({"bloque_id": ""}, "incomplete"), ({"justificacion": " "}, "justificacion"),
])
def test_the_curated_table_is_validated(tmp_path: Path, change: dict[str, str], message: str) -> None:
    columns = [*d.Gobierno.__dataclass_fields__, "justificacion"]
    first = dict(zip(columns, ("uno", "Uno", "2011-12-10", "2015-12-09", "x", "porque sí")))
    second = {**dict(zip(columns, ("dos", "Dos", "2015-12-10", "", "y", "porque sí"))), **change}
    write_csv(tmp_path / "gobiernos.csv", columns, [first, second])
    with pytest.raises(ValueError, match=message):
        d.load_gobiernos(tmp_path / "gobiernos.csv")


# --- votes that decided it ------------------------------------------------------------------------------

@pytest.mark.parametrize("caso, k", [
    # half of the votos emitidos: a tie does not pass, abstentions do not count
    (acta(124, 119), 3), (acta(120, 120, resultado=N), 1), (acta(119, 124, resultado=N), 3), (acta(3, 2, 200), 1),
    (acta(10, 5, tipo=MITAD_MAS_UNO), 3),
    # two thirds and three quarters admit equality
    (acta(160, 80, tipo=TERCIOS), 1), (acta(153, 87, resultado=N, tipo=TERCIOS), 7),
    (acta(150, 50, tipo=CUARTOS), 1), (acta(149, 51, resultado=N, tipo=CUARTOS), 1),
    # presentes: abstaining equals not supporting
    (acta(60, 40, 10, base=PRESENTES), 5), (acta(55, 40, 15, resultado=N, base=PRESENTES), 1),
    (acta(80, 20, 20, tipo=TERCIOS, base=PRESENTES), 1), (acta(90, 10, 20, tipo=CUARTOS, base=PRESENTES), 1),
    # members of the body: 129 of 257, 172, 193
    (acta(139, 113, base=CUERPO), 11), (acta(128, 20, resultado=N, base=CUERPO), 1),
    (acta(172, 30, tipo=TERCIOS, base=CUERPO), 1), (acta(171, 30, resultado=N, tipo=TERCIOS, base=CUERPO), 1),
    (acta(193, 1, tipo=CUARTOS, base=CUERPO), 1), (acta(192, 2, resultado=N, tipo=CUARTOS, base=CUERPO), 1),
])
def test_votes_to_change_the_result(caso: Acta, k: int) -> None:
    assert d.aprueba(caso, caso.afirmativos, caso.negativos, caso.presentes) == (caso.resultado == A)
    assert d.votos_para_cambiar(caso) == k


@pytest.mark.parametrize("caso", [
    acta(124, 119, tipo=None, base=None), acta(124, 119, fecha="2010-12-31"), acta(0, 0), acta(9, 9, resultado="EMPATE"),
    acta(9, 8, resultado=None), acta(100, 0, resultado=N, base=CUERPO),            # moving nobody can pass it
])
def test_votes_to_change_the_result_unknown(caso: Acta) -> None:
    assert d.votos_para_cambiar(caso) is None


def test_absences_that_were_enough() -> None:
    assert d.ausencias_alcanzaban(acta(111, 100, ausentes=11)) is True                 # 111 of 222 is not more than half
    assert d.ausencias_alcanzaban(acta(111, 100, ausentes=10)) is False
    assert d.ausencias_alcanzaban(acta(100, 111, ausentes=12, resultado=N)) is True
    assert d.ausencias_alcanzaban(acta(100, 111, ausentes=11, resultado=N)) is False
    assert d.ausencias_alcanzaban(acta(130, 20, ausentes=100, base=CUERPO)) is False   # they already counted as not supporting
    assert d.ausencias_alcanzaban(acta(120, 20, ausentes=9, resultado=N, base=CUERPO)) is True
    assert d.ausencias_alcanzaban(acta(60, 40, 10, ausentes=10, base=PRESENTES)) is True
    assert d.ausencias_alcanzaban(acta(111, 100, ausentes=11, tipo=None)) is None


# --- tables -------------------------------------------------------------------------------------------

def _tablas(*casos: tuple[str, str, list[Bloque]], mayoria: str = MITAD) -> tuple[list[dict], dict[tuple, dict]]:
    """`(fecha, fase, blocs)` per votación → rows of votacion_dinamica and bloque_apoyo_anual by key."""
    votaciones, cohesion = [], {name: [] for name in ("votacion_id", "bloque_id", "afirmativos", "negativos", "abstenciones",
                                                      "ausentes", "sin_votar", "posicion_mayoritaria")}
    for i, (fecha, fase, bloques) in enumerate(casos, 1):
        total = lambda name: sum(getattr(b, name) for b in bloques)
        a, n = total("afirmativos"), total("negativos")
        votaciones.append({"votacion_id": str(i), "fecha_hora": f"{fecha}T10:00:00", "anio": fecha[:4], "fase": fase,
                           "resultado": A if a > n else N, "tipo_mayoria": mayoria, "base_mayoria": EMITIDOS,
                           "presentes": str(a + n + total("abstenciones")),
                           **{name: str(total(name)) for name in ("afirmativos", "negativos", "abstenciones", "ausentes")}})
        for b in bloques:
            for name in cohesion:
                cohesion[name].append({"votacion_id": i, "posicion_mayoritaria": b.posicion}.get(name, getattr(b, name, None)))
    gobiernos = [d.Gobierno("uno", "Uno", "2015-12-10", "2019-12-09", "gob"), d.Gobierno("dos", "Dos", "2019-12-10", "", "opo")]
    tablas = d.tablas(votaciones, cohesion, gobiernos)
    rows = lambda name: [dict(zip(tablas[name], values)) for values in zip(*tablas[name].values())]
    return rows("votacion_dinamica"), {(r["bloque_id"], r["anio"], r["gobierno_id"], r["alcance"]): r for r in rows("bloque_apoyo_anual")}


def test_support_in_four_parts_against_a_line_that_votes_no() -> None:
    ley = [bloque("gob", 0, 40, ausentes=2), bloque("opo", 50, 0, sin_votar=1), bloque("ter", 6, 9, 3, 4)]
    [row], apoyo = _tablas(("2018-05-01", "GENERAL", ley))
    assert (row["tipo"], row["linea_gobierno"], row["oposicion_bloque_id"], row["posicion_oposicion"]) == \
        ("GOBIERNO_VS_OPOSICION", N, "opo", A)
    assert (row["terceros_con_gobierno"], row["terceros_contra_gobierno"], row["votos_para_cambiar"]) == (9, 6, 4)
    for alcance in (d.FONDO, d.TODAS):
        ter = apoyo[("ter", 2018, "uno", alcance)]
        assert [ter[c] for c in d.APOYO_COUNTS] == [1, 9, 6, 3, 4, 1, 1]                # 6 yes votes ≥ 4: decisive
        assert apoyo[("gob", 2018, "uno", alcance)]["decisivas"] == 0                   # it lost: it could not turn the result
    assert apoyo[("opo", 2018, "uno", d.TODAS)]["ausentes"] == 0                        # the chair is not an absence


def test_scope_consensus_and_votaciones_without_line() -> None:
    dividida = [bloque("gob", 40), bloque("opo", 0, 30)]
    _, apoyo = _tablas(("2018-05-01", "GENERAL", dividida), ("2018-05-01", "OTRA", dividida), ("2018-05-01", "PARTICULAR", dividida),
                       ("2018-05-01", "MOCION", dividida), ("2018-05-01", "APARTAMIENTO", dividida),
                       ("2018-05-01", "GENERAL", [bloque("gob", 40), bloque("opo", 30)]),              # consensus: out
                       ("2018-05-01", "GENERAL", [bloque("gob", 0, 0, 40), bloque("opo", 0, 30)]))     # no line: only `evaluables`
    fondo, todas = (apoyo[("opo", 2018, "uno", alcance)] for alcance in (d.FONDO, d.TODAS))
    assert (fondo["votaciones"], fondo["contra"], fondo["evaluables"]) == (2, 60, 3)
    assert (todas["votaciones"], todas["contra"], todas["evaluables"]) == (5, 150, 6)


def test_a_bloc_that_only_figures_as_not_voting_does_not_count_the_votacion() -> None:
    gob, opo = bloque("gob", 40), bloque("opo", 0, 30)
    _, apoyo = _tablas(("2020-05-01", "GENERAL", [gob, opo, bloque("ter", 0, 2), bloque("mudo", sin_votar=3)]),
                       ("2020-05-01", "GENERAL", [gob, opo, bloque("ter", sin_votar=2), bloque("mudo", sin_votar=3)]),
                       ("2020-05-01", "GENERAL", [gob, opo, bloque("ter", ausentes=1, sin_votar=1)]))      # absent does count
    for alcance in (d.FONDO, d.TODAS):
        assert [apoyo[("ter", 2020, "dos", alcance)][c] for c in d.APOYO_COUNTS] == [2, 2, 0, 0, 1, 2, 0]
        assert ("mudo", 2020, "dos", alcance) not in apoyo                              # nothing to count: no row


def test_no_row_when_nothing_was_counted() -> None:
    sin_linea = ("2018-05-01", "GENERAL", [bloque("gob", 0, 0, 40), bloque("opo", 5, 30)])
    _, apoyo = _tablas(sin_linea)
    assert [apoyo[("opo", 2018, "uno", d.FONDO)][c] for c in d.APOYO_COUNTS] == [0, 0, 0, 0, 0, 1, 1]   # it can still be decisive
    assert _tablas(sin_linea, mayoria="")[1] == {}                                                      # nor that, without its majority


def test_december_with_two_governments_and_votes_before_the_first() -> None:
    bloques = [bloque("gob", 40), bloque("opo", 0, 30)]
    rows, apoyo = _tablas(("2015-12-09", "GENERAL", bloques), ("2019-12-09", "GENERAL", bloques), ("2019-12-10", "GENERAL", bloques))
    assert [(r["votacion_id"], r["gobierno_id"], r["linea_gobierno"]) for r in rows] == [(2, "uno", A), (3, "dos", N)]
    assert apoyo[("gob", 2019, "uno", d.FONDO)]["con"] == 40 and apoyo[("gob", 2019, "dos", d.FONDO)]["contra"] == 40
