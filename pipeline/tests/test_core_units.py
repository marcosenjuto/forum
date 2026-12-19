"""Unit tests of the normalization rules on small synthetic inputs."""
from datetime import date

import pytest

from pipeline.core import bloques, fusiones, legisladores, sesiones
from pipeline.core.audit import Audit
from pipeline.core.distritos import TOTAL_BANCAS, alias_rows, distrito_rows, resolve_distrito


def _row(pid: str, inicio: str, jur: str, cese: str, bloque: str, b_ini: str, b_fin: str, fin: str = "") -> dict[str, str]:
    stamp = lambda d: f"{d}T00:00:00" if d else ""
    nominal_end = fin or f"{int(inicio[:4]) + 4}-12-09"
    return {"ID": pid, "APELLIDO": "PEREZ", "NOMBRE": "ANA", "GENERO": "F", "DISTRITO": "CORDOBA",
            "INICIO": stamp(inicio), "FIN": stamp(nominal_end), "JURAMENTO": stamp(jur), "CESE": stamp(cese),
            "BLOQUE": bloque, "BLOQUE_INICIO": stamp(b_ini), "BLOQUE_FIN": stamp(b_fin)}


@pytest.mark.parametrize("inicio, juramento, expected", [
    ("2021-12-10", "2021-12-07", "2021-12-10"),   # sworn at the preparatory session
    ("2021-12-10", "", "2021-12-10"),             # oath not published
    ("2021-12-10", "2023-08-23", "2023-08-23"),   # mid-term replacement
    ("2021-12-10", "2023-12-07", "2023-12-10"),   # replacement sworn with the next cohort
    ("2007-12-10", "2007-12-19", "2007-12-19"),   # late oath after the renewal date
    ("2019-12-10", "2020-12-03", "2020-12-03"),   # early December of a non-renewal year
])
def test_effective_start(inicio: str, juramento: str, expected: str) -> None:
    assert legisladores.effective_start(inicio, juramento) == expected


def test_district_resolution_and_apportionment() -> None:
    assert TOTAL_BANCAS == 257 and len(distrito_rows()) == 24
    for spelling in ("C.A.B.A.", "CIUDAD DE BUENOS AIRES", "Capital Federal", "CABA", "caba"):
        assert resolve_distrito(spelling) == "AR-C"
    assert resolve_distrito("BUENOS AIRES") == "AR-B"
    assert resolve_distrito("Tucumán") == resolve_distrito("TUCUMAN") == "AR-T"
    assert resolve_distrito("Atlantis") is None


def test_unmapped_district_spelling_fails_loudly() -> None:
    with pytest.raises(ValueError):
        alias_rows([("Atlantis", "x.csv")])


def test_mandates_merge_bloc_rows_and_personas_are_unique() -> None:
    rows = [_row("HCDN1", "2021-12-10", "2021-12-07", "2025-12-09", "UCR", "2021-12-10", "2023-12-09"),
            _row("HCDN1", "2021-12-10", "2021-12-07", "2025-12-09", "PRO", "2023-12-10", "2025-12-09")]
    audit = Audit()
    mandatos = legisladores.build_mandatos(rows, audit)
    personas = legisladores.build_personas(rows, audit)
    assert [m["mandato_id"] for m in mandatos] == ["HCDN1-2021"]
    assert mandatos[0]["distrito_id"] == "AR-X" and mandatos[0]["desde"] == "2021-12-10"
    assert personas == [{"persona_id": "HCDN1", "apellido": "PEREZ", "nombre": "ANA", "nombre_completo": "PEREZ, ANA",
                         "nombre_clave": "PEREZ ANA", "genero": "F"}]
    assert not audit.issues


def test_conflicting_mandate_columns_are_an_error() -> None:
    rows = [_row("HCDN1", "2021-12-10", "2021-12-07", "2025-12-09", "UCR", "2021-12-10", "2023-12-09"),
            _row("HCDN1", "2021-12-10", "2021-12-07", "2024-01-01", "PRO", "2023-12-10", "2025-12-09")]
    with pytest.raises(ValueError):
        legisladores.build_mandatos(rows, Audit())


def test_overlapping_mandates_are_reported() -> None:
    rows = [_row("HCDN1", "2017-12-10", "2017-12-06", "2021-12-09", "UCR", "2017-12-10", "2021-12-09"),
            _row("HCDN1", "2019-12-10", "2019-12-04", "2023-12-09", "UCR", "2019-12-10", "2023-12-09")]
    audit = Audit()
    legisladores.build_mandatos(rows, audit)
    assert [(i["clave"], i["regla"]) for i in audit.issues] == [("HCDN1-2019", "mandatos_solapados")]


def test_seat_counts_and_deviations() -> None:
    mandatos = [
        {"distrito_id": "AR-X", "desde": "2020-01-01", "hasta": "2020-01-10"},
        {"distrito_id": "AR-X", "desde": "2020-01-05", "hasta": "2020-01-20"},
    ]
    runs = legisladores.seat_counts(mandatos, date(2020, 1, 1), date(2020, 1, 31))
    assert [(a.isoformat(), b.isoformat(), sum(c.values())) for a, b, c in runs] == [
        ("2020-01-01", "2020-01-04", 1), ("2020-01-05", "2020-01-10", 2),
        ("2020-01-11", "2020-01-20", 1), ("2020-01-21", "2020-01-31", 0)]
    assert legisladores.in_office_on(mandatos, "2020-01-07") == 2


def test_blocs_merge_only_case_accents_punctuation() -> None:
    found = [("COALICION CIVICA", "a"), ("Coalición Cívica", "b"), ("COALICION CIVICA - ARI", "a"),
             ("AVANZA LIBERTAD", "a"), ("LA LIBERTAD AVANZA", "a"), ("PTS-FIT", "a"), ("PTS - FIT", "a")]
    bloque_rows, aliases = bloques.build_bloques(found)
    assert [b["bloque_id"] for b in bloque_rows] == [
        "avanza-libertad", "coalicion-civica", "coalicion-civica-ari", "la-libertad-avanza", "pts-fit"]
    assert {a["alias"]: a["bloque_id"] for a in aliases}["Coalición Cívica"] == "coalicion-civica"
    assert next(b["nombre"] for b in bloque_rows if b["bloque_id"] == "coalicion-civica") == "Coalición Cívica"
    reasons = {(c["bloque_id_a"], c["bloque_id_b"]): c["motivo"] for c in bloques.review_candidates(bloque_rows, [])}
    assert reasons[("avanza-libertad", "la-libertad-avanza")] == "mismas_palabras"
    assert reasons[("coalicion-civica", "coalicion-civica-ari")] == "prefijo"


def test_membership_rules() -> None:
    rows = [
        _row("HCDN1", "2021-12-10", "2021-12-07", "2025-12-03", "UCR", "2021-12-10", "2023-12-09"),
        _row("HCDN1", "2021-12-10", "2021-12-07", "2025-12-03", "PRO", "2023-12-10", "2025-12-09"),   # runs past cese
        _row("HCDN1", "2021-12-10", "2021-12-07", "2025-12-03", "PRO", "2025-12-10", "2025-12-09"),   # inverted
        _row("HCDN1", "2021-12-10", "2021-12-07", "2025-12-03", "GEN", "2026-01-01", "2026-06-30"),   # out of office
        _row("HCDN2", "2021-12-10", "2021-12-20", "2025-12-09", "UCR", "2021-12-10", "2025-12-09"),   # before oath
        _row("HCDN2", "2025-12-10", "", "2029-12-09", "UCR", "2021-12-10", "2025-12-09"),             # repeated
        _row("HCDN2", "2021-12-10", "2021-12-20", "2025-12-09", "UCR", "2022-01-01", "2022-01-01"),   # nested
    ]
    audit = Audit()
    mandatos = legisladores.build_mandatos(rows, audit)
    membresias = bloques.build_membresias(rows, mandatos, audit)
    assert [(m["persona_id"], m["bloque_id"], m["inicio"], m["fin"], m["mandato_id"]) for m in membresias] == [
        ("HCDN1", "gen", "2026-01-01", "2026-06-30", ""),
        ("HCDN1", "pro", "2023-12-10", "2025-12-03", "HCDN1-2021"),
        ("HCDN1", "ucr", "2021-12-10", "2023-12-09", "HCDN1-2021"),
        ("HCDN2", "ucr", "2021-12-10", "2025-12-09", "HCDN2-2021"),
    ]
    assert sorted(f["regla"] for f in audit.fixes) == [
        "fin_recortado_a_cese", "intervalo_contenido_descartado", "intervalo_invertido_descartado"]
    assert sorted(i["regla"] for i in audit.issues) == ["bloque_inicia_antes_de_jura", "membresia_fuera_de_mandato"]


def _sesion(periodo_id: str, no: str, tipo: str, inicio: str, fin: str, camara: str = "DIPUTADOS") -> dict[str, str]:
    return {"REUNION_NO": no, "REUNION_TIPO": tipo, "SESION_NO": "0", "REUNION_INICIO": inicio, "REUNION_FIN": fin,
            "SESION_CAMARA": camara, "PERIODO_ID": periodo_id}


def _diario(periodo: str, reunion: str, tipo: str, fecha: str) -> dict[str, str]:
    return {"PERIODO": periodo, "REUNION": reunion, "SESION": "", "TIPO_SESION": tipo, "FECHA": f"{fecha} 00:00:00.000"}


def test_date_shift_is_measured_and_applied() -> None:
    raw = [_sesion("HCDN140R01", "1", "Especial", "2022-03-08T12:00:00", "2022-03-08T20:00:00"),
           _sesion("HCDN140R02", "2", "Especial", "2022-03-15T12:00:00", "2022-03-15T02:00:00"),
           _sesion("HCDN140A01", "1", "Apertura Ordinarias", "2022-02-27T11:00:00", "2022-02-27T13:00:00", "ASAMBLEA")]
    diarios = [_diario("140", "1", "Especial", "2022-03-10"), _diario("140", "2", "Especial", "2022-03-17"),
               _diario("140", "1", "Apertura Ordinarias", "2022-03-01")]
    shift = sesiones.estimate_date_shift(raw, diarios)
    audit = Audit()
    reuniones = {r["reunion_id"]: r for r in sesiones.build_reuniones(raw, shift, audit)}
    assert shift == 2
    assert reuniones["HCDN140A01"]["inicio"] == "2022-03-01T11:00:00"
    assert (reuniones["HCDN140R02"]["inicio"], reuniones["HCDN140R02"]["fin"]) == ("2022-03-17T12:00:00", "")
    assert sum(f["regla"] == "fecha_desplazada" for f in audit.fixes) == 6
    assert [f["clave"] for f in audit.fixes if f["regla"] == "fin_invertido_anulado"] == ["HCDN140R02"]
    assert sesiones.reconcile_with_diarios(list(reuniones.values()), diarios) == []


def test_date_shift_without_consensus_is_an_error() -> None:
    raw = [_sesion(f"HCDN140R0{i}", str(i), "Especial", f"2022-03-0{i}T12:00:00", f"2022-03-0{i}T20:00:00") for i in (1, 2, 3)]
    diarios = [_diario("140", "1", "Especial", "2022-03-01"), _diario("140", "2", "Especial", "2022-03-05"),
               _diario("140", "3", "Especial", "2022-03-12")]
    with pytest.raises(ValueError):
        sesiones.estimate_date_shift(raw, diarios)


def test_period_suffix_decoding() -> None:
    rows = [{"ID": "HCDN144O", "PERIODO": "144", "SESIONES": "2026-03-01 00:00:00.000",
             "INICIO": "2026-03-01 00:00:00.000", "FIN": "2026-11-30 00:00:00.000"},
            {"ID": "HCDN143E", "PERIODO": "143", "SESIONES": "2025-03-01 00:00:00.000",
             "INICIO": "2025-12-01 00:00:00.000", "FIN": "2026-02-28 00:00:00.000"}]
    periodos = sesiones.build_periodos(rows, Audit())
    assert [(p["periodo_id"], p["numero"], p["tipo"], p["inicio"]) for p in periodos] == [
        ("HCDN143E", 143, "extraordinario", "2025-12-01"), ("HCDN144O", 144, "ordinario", "2026-03-01")]


def test_fused_persona_ids_move_mandates_and_blocs_to_the_canonical_id() -> None:
    rows = [_row("HCDN1", "2009-12-10", "2009-12-03", "2013-12-09", "UCR", "2009-12-10", "2013-12-09"),
            _row("HCDN9", "2021-12-10", "2021-12-07", "2025-12-09", "PRO", "2021-12-10", "2025-12-09"),
            _row("HCDN5", "2021-12-10", "2021-12-07", "2025-12-09", "PRO", "2021-12-10", "2025-12-09")]
    merges = [{"id_canonico": "HCDN1", "id_alias": "HCDN9", "foto_code": "A1", "justificacion": "mismo foto_code"}]
    fused = fusiones.apply_merges(rows, merges)
    assert [r["ID"] for r in fused] == ["HCDN1", "HCDN1", "HCDN5"] and rows[1]["ID"] == "HCDN9"        # input untouched
    audit = Audit()
    mandatos = legisladores.build_mandatos(fused, audit)
    assert [m["mandato_id"] for m in mandatos] == ["HCDN1-2009", "HCDN1-2021", "HCDN5-2021"]
    assert [p["persona_id"] for p in legisladores.build_personas(fused, audit)] == ["HCDN1", "HCDN5"]
    membresias = bloques.build_membresias(fused, mandatos, audit)
    assert [(m["persona_id"], m["bloque_id"], m["mandato_id"]) for m in membresias] == [
        ("HCDN1", "pro", "HCDN1-2021"), ("HCDN1", "ucr", "HCDN1-2009"), ("HCDN5", "pro", "HCDN5-2021")]
    assert not [i for i in audit.issues if i["regla"] == "mandatos_solapados"]
    assert fusiones.alias_rows(merges) == [{"persona_id_alias": "HCDN9", "persona_id": "HCDN1", "foto_code": "A1",
                                            "justificacion": "mismo foto_code"}]
    with pytest.raises(ValueError):                                   # an id the roster does not have
        fusiones.apply_merges(rows, [{**merges[0], "id_alias": "HCDN404"}])


def test_curated_persona_id_merges_are_well_formed() -> None:
    merges = fusiones.load_merges()
    assert len(merges) == 7 and all(m["id_canonico"] < m["id_alias"] and m["foto_code"] and len(m["justificacion"]) > 40 for m in merges)


def test_equivalent_blocs_collapse_into_the_canonical_id() -> None:
    equivalences = bloques.load_equivalences()
    assert equivalences["mov-pop-neuquino"] == "movimiento-popular-neuquino" and not set(equivalences) & set(equivalences.values())
    assert bloques.canonical_bloque_id("Mov Pop Neuquino") == bloques.canonical_bloque_id("MOVIMIENTO POPULAR NEUQUINO")
    assert bloques.canonical_bloque_id("Frente de Todos") == "frente-de-todos" != bloques.canonical_bloque_id("Unión por la Patria")
    found = [(alias.replace("-", " ").upper(), "a.csv") for pair in equivalences.items() for alias in pair]
    rows, aliases = bloques.build_bloques(found + [("MOV POP NEUQUINO", "a.csv"), ("Movimiento Popular Neuquino", "b.csv")])
    assert {r["bloque_id"] for r in rows} == set(equivalences.values())
    mpn = next(r for r in rows if r["bloque_id"] == "movimiento-popular-neuquino")
    assert mpn["clave"] == "MOVIMIENTO POPULAR NEUQUINO"                # the name comes from the canonical spelling
    assert {a["bloque_id"] for a in aliases if "NEUQUINO" in a["alias"].upper()} == {"movimiento-popular-neuquino"}
    resolver = bloques.EquivalentBlocResolver(r["bloque_id"] for r in rows)
    assert resolver.resolve("Mov. Pop. Neuquino") == "movimiento-popular-neuquino" and resolver.resolve("Atlantis") is None
    bloques.check_equivalences(aliases)
    with pytest.raises(ValueError):                                     # the curated ids must exist in the sources
        bloques.check_equivalences([{"alias": "UCR"}])


def test_reuniones_from_diarios_adds_only_meetings_after_ckan():
    from pipeline.core.audit import Audit
    from pipeline.core.sesiones import reuniones_from_diarios
    from pipeline.speeches.parse import Cover

    ckan = [{"reunion_id": "HCDN144R07", "periodo": 144, "reunion_no": 7, "camara": "DIPUTADOS", "inicio": "2026-09-09T12:06:00"}]
    periodos = [{"numero": 144, "inicio": "2026-03-01", "fin": "2026-11-30"}]
    covers = [
        ("diario_202609097.pdf", Cover("2026-09-09", 7, 7, 144, "sesión", "6° SESIÓN ORDINARIA")),
        ("diario_202610158.pdf", Cover("2026-10-15", 8, 8, 144, "minoría", "EXPRESIONES EN MINORÍA")),
        ("diario_2026121613.pdf", Cover("2026-12-16", 13, 13, None, "sesión", "1°Sesión Extraordinaria (Especial)")),
        ("diario_2026120212.pdf", Cover("2026-12-02", 12, 12, None, "sesión", "Sesión Preparatoria")),
    ]
    audit = Audit()
    rows = reuniones_from_diarios(covers, ckan, periodos, audit)
    assert [(r["reunion_id"], r["tipo"], r["sesion_no"], r["inicio"], r["fin"]) for r in rows] == [
        ("HCDN144R08", "Minoría", None, "2026-10-15", ""),
        ("HCDN144R13", "Especial", 1, "2026-12-16", ""),       # period from the March-February year
        ("HCDN144R12", "Preparatoria", None, "2026-12-02", ""),
    ]
    assert {i["regla"] for i in audit.issues} == {"reunion_solo_en_diario"}
