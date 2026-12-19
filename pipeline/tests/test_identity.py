from datetime import date

import pytest

from pipeline import paths
from pipeline.identity import BlocResolver, IdentityResolver, MatchStatus, split_name

PERSONAS = [
    {"persona_id": "P1", "apellido": "AGÜERO", "nombre": "GUILLERMO CESAR", "nombre_completo": "AGÜERO, GUILLERMO CESAR"},
    {"persona_id": "P2", "apellido": "MARTINEZ", "nombre": "MARIA ROSA", "nombre_completo": "MARTINEZ, MARIA ROSA"},
    {"persona_id": "P3", "apellido": "MARTINEZ", "nombre": "MARIA", "nombre_completo": "MARTINEZ, MARIA"},
    {"persona_id": "P4", "apellido": "MARTINEZ", "nombre": "MARIA LUISA", "nombre_completo": "MARTINEZ, MARIA LUISA"},
    {"persona_id": "P5", "apellido": "DE LA SOTA", "nombre": "NATALIA", "nombre_completo": "DE LA SOTA, NATALIA"},
    {"persona_id": "P6", "apellido": "GONZALEZ", "nombre": "JUAN", "nombre_completo": "GONZALEZ, JUAN"},
]


def _mandato(persona: str, distrito: str, desde: str, hasta: str) -> dict[str, str]:
    return {"mandato_id": f"{persona}-{desde[:4]}", "persona_id": persona, "distrito_id": distrito, "desde": desde, "hasta": hasta}


MANDATOS = [
    _mandato("P1", "AR-H", "2025-12-10", "2029-12-09"),
    _mandato("P2", "AR-B", "2021-12-10", "2025-12-09"),
    _mandato("P3", "AR-C", "2021-12-10", "2025-12-09"),
    _mandato("P4", "AR-B", "2021-12-10", "2023-06-30"),
    _mandato("P5", "AR-X", "2021-12-10", "2025-12-09"),
    _mandato("P5", "AR-X", "2025-12-10", "2029-12-09"),
    _mandato("P6", "AR-S", "2019-12-10", "2023-12-09"),
]


@pytest.fixture(scope="module")
def resolver() -> IdentityResolver:
    return IdentityResolver(PERSONAS, MANDATOS)


def test_split_name() -> None:
    assert split_name("Agüero, Guillermo César") == (("AGUERO",), ("GUILLERMO", "CESAR"))
    assert split_name("DE LA SOTA NATALIA") == (("DE", "LA", "SOTA", "NATALIA"), ())


@pytest.mark.parametrize("name", ["AGUERO, GUILLERMO CESAR", "Agüero, Guillermo César", "AGÜERO GUILLERMO CESAR"])
def test_exact_match_ignores_accents_case_and_comma(resolver: IdentityResolver, name: str) -> None:
    result = resolver.match(name, "CHACO", date(2026, 5, 1))
    assert (result.status, result.persona_id, result.method) == (MatchStatus.MATCHED, "P1", "exact")


def test_province_aliases_restrict_the_search(resolver: IdentityResolver) -> None:
    for province in ("C.A.B.A.", "CIUDAD DE BUENOS AIRES", "Capital Federal", "CABA"):
        assert resolver.match("MARTINEZ, MARIA", province, date(2022, 6, 1)).persona_id == "P3"


def test_exact_beats_longer_namesakes_without_province(resolver: IdentityResolver) -> None:
    result = resolver.match("MARTINEZ, MARIA", None, date(2022, 6, 1))
    assert (result.status, result.persona_id, result.method) == (MatchStatus.MATCHED, "P3", "exact")
    assert {c.persona_id for c in result.candidates} == {"P2", "P3", "P4"}


def test_dropped_middle_name_matches_when_unique(resolver: IdentityResolver) -> None:
    result = resolver.match("AGUERO, GUILLERMO", "CHACO", date(2026, 5, 1))
    assert (result.status, result.persona_id, result.method) == (MatchStatus.MATCHED, "P1", "given_names_prefix")


def test_ambiguity_returns_candidates_and_no_id(resolver: IdentityResolver) -> None:
    result = resolver.match("MARTINEZ, MARIA", "BUENOS AIRES", date(2022, 6, 1))
    assert (result.status, result.persona_id) == (MatchStatus.AMBIGUOUS, None)
    assert [c.persona_id for c in result.candidates] == ["P2", "P4"]


def test_date_disambiguates_namesakes(resolver: IdentityResolver) -> None:
    result = resolver.match("MARTINEZ, MARIA", "BUENOS AIRES", date(2024, 6, 1))
    assert (result.status, result.persona_id) == (MatchStatus.MATCHED, "P2")


def test_person_covering_the_date_wins_over_tolerance_only(resolver: IdentityResolver) -> None:
    result = resolver.match("MARTINEZ, MARIA", "BUENOS AIRES", date(2023, 7, 5))
    assert (result.status, result.persona_id) == (MatchStatus.MATCHED, "P2")
    assert [(c.persona_id, c.covers_date) for c in result.candidates] == [("P2", True), ("P4", False)]


def test_tolerance_window(resolver: IdentityResolver) -> None:
    assert resolver.match("GONZALEZ, JUAN", "SANTA FE", date(2023, 12, 20)).persona_id == "P6"
    assert resolver.match("GONZALEZ, JUAN", "SANTA FE", date(2023, 12, 20), tolerance_days=0).status is MatchStatus.NOT_FOUND
    assert resolver.match("GONZALEZ, JUAN", "SANTA FE", date(2024, 3, 1)).status is MatchStatus.NOT_FOUND


def test_consecutive_mandates_of_one_person_are_not_ambiguous(resolver: IdentityResolver) -> None:
    result = resolver.match("DE LA SOTA, NATALIA", "CORDOBA", date(2025, 12, 10))
    assert (result.status, result.persona_id) == (MatchStatus.MATCHED, "P5")
    assert len(result.candidates) == 1 and result.candidates[0].mandato_id == "P5-2025"


def test_wrong_province_is_not_matched_but_listed(resolver: IdentityResolver) -> None:
    result = resolver.match("AGUERO, GUILLERMO CESAR", "SALTA", date(2026, 5, 1))
    assert (result.status, result.persona_id) == (MatchStatus.NOT_FOUND, None)
    assert [c.persona_id for c in result.candidates] == ["P1"]


def test_unknown_province_never_widens_silently(resolver: IdentityResolver) -> None:
    result = resolver.match("AGUERO, GUILLERMO CESAR", "Atlantis", date(2026, 5, 1))
    assert (result.status, result.persona_id) == (MatchStatus.NOT_FOUND, None)
    assert [c.persona_id for c in result.candidates] == ["P1"]


def test_misspelling_is_only_a_fuzzy_candidate(resolver: IdentityResolver) -> None:
    result = resolver.match("AGUERO, GUILERMO CESAR", "CHACO", date(2026, 5, 1))
    assert (result.status, result.persona_id) == (MatchStatus.NOT_FOUND, None)
    assert [(c.persona_id, c.method) for c in result.candidates] == [("P1", "fuzzy")]


def test_surname_only(resolver: IdentityResolver) -> None:
    assert resolver.match("AGUERO", "CHACO", date(2026, 5, 1)).method == "surname_only"
    assert resolver.match("MARTINEZ", "BUENOS AIRES", date(2022, 6, 1)).status is MatchStatus.AMBIGUOUS


def test_bloc_resolver() -> None:
    blocs = BlocResolver(["ucr-union-civica-radical", "la-libertad-avanza", "pro"])
    assert blocs.resolve("Ucr - Union Civica Radical") == "ucr-union-civica-radical"
    assert blocs.resolve("UCR - UNIÓN CÍVICA RADICAL") == "ucr-union-civica-radical"
    assert blocs.resolve("La Libertad Avanza") == "la-libertad-avanza"
    assert blocs.resolve("LLA") is None


def test_real_data_examples() -> None:
    """Vote-site style inputs against the normalized output of the last run."""
    if not (paths.NORMALIZED_DIR / "mandatos.csv").exists():
        pytest.skip("run `python -m pipeline run core` first")
    identity = IdentityResolver.from_normalized()
    blocs = BlocResolver.from_normalized()
    assert identity.match("AGUERO, GUILLERMO CESAR", "CHACO", date(2026, 6, 1)).persona_id is not None
    assert identity.match("AJMECHET, SABRINA", "C.A.B.A.", date(2024, 6, 1)).persona_id == "HCDN2916"
    assert identity.match("SOLA, FELIPE CARLOS", "Buenos Aires", date(2012, 6, 1)).persona_id == "HCDN1089"
    assert blocs.resolve("Ucr - Union Civica Radical") == "ucr-union-civica-radical"
    assert blocs.resolve("Frente de Todos") == "frente-de-todos"
