import pytest

from pipeline.text import compact_key, has_time_component, iso_date, iso_datetime, normalize_key, slugify


@pytest.mark.parametrize("raw, expected", [
    ("Agüero, Guillermo César", "AGUERO GUILLERMO CESAR"),
    ("GARRAMUÑO", "GARRAMUNO"),
    ("  UCR - Unión   Cívica Radical ", "UCR UNION CIVICA RADICAL"),
    ("PARTIDO OBRERO – FRENTE", "PARTIDO OBRERO FRENTE"),
    ("", ""),
])
def test_normalize_key(raw: str, expected: str) -> None:
    assert normalize_key(raw) == expected


def test_compact_key_drops_every_separator() -> None:
    assert compact_key("C.A.B.A.") == compact_key("caba") == "CABA"


def test_slugify() -> None:
    assert slugify("Ucr - Union Civica Radical") == "ucr-union-civica-radical"


@pytest.mark.parametrize("raw, expected", [
    ("2009-12-10T00:00:00", "2009-12-10"),
    ("2026-03-01 00:00:00.000", "2026-03-01"),
    ("2025-12-03", "2025-12-03"),
    ("", ""),
])
def test_iso_date_accepts_every_source_layout(raw: str, expected: str) -> None:
    assert iso_date(raw) == expected


def test_iso_datetime_keeps_time() -> None:
    assert iso_datetime("2019-12-19T14:48:25") == "2019-12-19T14:48:25"


def test_unknown_date_layout_is_an_error() -> None:
    with pytest.raises(ValueError):
        iso_date("10/12/2009")


def test_has_time_component() -> None:
    assert has_time_component("2019-12-19T14:48:25")
    assert not has_time_component("2019-12-19T00:00:00")
    assert not has_time_component("")
