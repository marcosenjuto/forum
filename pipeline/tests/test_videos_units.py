"""Stage `videos` on synthetic data: locating a vote in the archive, official seconds, meeting assignment."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone

from pipeline.votes.parse import video_url
from pipeline.videos import collect
from pipeline.videos.run import LEAD_S, Video, asignar_reuniones, build, cierre_utc, oficial, ubicar


def _video(vid: str, inicio: str, duracion: int, titulo: str = "SESIÓN") -> Video:
    return Video(vid, titulo, datetime.fromisoformat(inicio).astimezone(timezone.utc), duracion)


def _reunion(rid: str, inicio: str, fin: str = "", camara: str = "DIPUTADOS") -> dict[str, str]:
    return {"reunion_id": rid, "inicio": inicio, "fin": fin, "camara": camara}


# Sesión del 26-11-2026, medida a mano: la 2da parte arrancó 03:09:25 UTC y la votación 6083 cerró 04:32:39 (Buenos Aires).
PARTE_1 = _video("p1", "2026-11-26T15:15:19+00:00", 42900)
PARTE_2 = _video("p2", "2026-11-27T03:09:25+00:00", 18276)


def test_cierre_is_buenos_aires_time():
    assert cierre_utc("2026-11-27T04:32:39") == datetime(2026, 11, 27, 7, 32, 39, tzinfo=timezone.utc)


def test_ubicar_opens_lead_before_the_close():
    video, segundo = ubicar(cierre_utc("2026-11-27T04:32:39"), [PARTE_1, PARTE_2])
    assert video.id == "p2"
    assert segundo == 15794 - LEAD_S


def test_ubicar_prefers_the_part_with_room_around_the_vote():
    # 00:09:50 Buenos Aires is in both parts (they overlap ~1 min): 42871 s into part 1, 25 s into part 2.
    video, segundo = ubicar(cierre_utc("2026-11-27T00:09:50"), [PARTE_1, PARTE_2])
    assert video.id == "p1"
    assert segundo == 42871 - LEAD_S


def test_ubicar_outside_every_archive():
    assert ubicar(cierre_utc("2026-11-27T05:20:00"), [PARTE_1, PARTE_2]) is None
    assert ubicar(cierre_utc("2026-11-26T12:00:00"), [PARTE_1, PARTE_2]) is None


def test_ubicar_never_negative():
    _, segundo = ubicar(cierre_utc("2026-11-26T12:16:00"), [PARTE_1])
    assert segundo == 0


def test_oficial_only_when_the_acta_points_into_a_video():
    assert oficial({"tipo": "youtube", "id": "abc", "inicio": 18383, "fin": 18386}) == ("abc", 18383, 18386)
    assert oficial({"tipo": "youtube", "id": "clip", "inicio": 1, "fin": 107}) is None
    assert oficial({"tipo": "youtube", "id": "clip", "inicio": None, "fin": None}) is None
    assert oficial({"tipo": "argos", "url": "https://argos.hcdn.gob.ar/x/manifest.mpd"}) is None
    assert oficial(None) is None


def test_video_url_of_the_acta():
    assert video_url({"tipo": "youtube", "id": "abc", "inicio": 18383, "fin": 18386}) == "https://www.youtube.com/watch?v=abc&t=18383s"
    assert video_url({"tipo": "youtube", "id": "clip", "inicio": 1, "fin": 107}) == "https://www.youtube.com/watch?v=clip"
    assert video_url({"tipo": "youtube", "id": "clip", "inicio": None}) == "https://www.youtube.com/watch?v=clip"
    assert video_url({"tipo": "argos", "url": "x.mpd"}) == ""
    assert video_url(None) == ""


def test_asignar_by_overlap_then_votes_then_continuity_then_date():
    minoria = _video("min", "2025-03-19T22:25:00+00:00", 5400, "EXPRESIONES EN MINORÍA")
    sesion = _video("ses", "2025-03-19T13:20:00+00:00", 25000)
    parte1 = _video("a1", "2026-12-16T15:15:17+00:00", 42895)
    parte2 = _video("a2", "2026-12-17T03:08:23+00:00", 12625)
    suelto = _video("suelto", "2024-05-02T14:00:00+00:00", 3600)
    reuniones = [
        _reunion("R02", "2025-03-19T10:24:00", "2025-03-19T17:01:00"),
        _reunion("R03", "2025-03-19T19:31:00", "2025-03-19T20:56:00"),
        _reunion("R13", "2026-12-16"),                                  # only the date: from a diary cover
        _reunion("RX", "2024-05-02"),
    ]
    asignado = asignar_reuniones([sesion, minoria, parte1, parte2, suelto], {"a2": Counter({"R13": 5})}, reuniones)
    assert asignado == {"ses": "R02", "min": "R03", "a2": "R13", "a1": "R13", "suelto": "RX"}


def test_asignar_leaves_ambiguous_dates_alone():
    asamblea = _video("asam", "2015-12-04T15:00:00+00:00", 2000)
    reuniones = [_reunion("A03", "2015-12-04"), _reunion("R10", "2015-12-04")]
    assert asignar_reuniones([asamblea], {}, reuniones) == {}


def test_build_rows_and_parts():
    bundle = {"videos": [
        {"id": "p2", "titulo": "2da. Parte", "inicio": "2026-11-27T03:09:25+00:00", "fin_vivo": None, "duracion": 18276},
        {"id": "p1", "titulo": "1ra. Parte", "inicio": "2026-11-26T15:15:19+00:00", "fin_vivo": None, "duracion": 42900},
    ]}
    actas = [
        {"id": 6083, "video": {"tipo": "youtube", "id": "clip6083", "inicio": None, "fin": None}},
        {"id": 7000, "video": {"tipo": "youtube", "id": "otra", "inicio": 500, "fin": 600}},
        {"id": 7001, "video": None},
    ]
    votaciones = [
        {"votacion_id": "6083", "fecha_hora": "2026-11-27T04:32:39", "reunion_id": "R11"},
        {"votacion_id": "7000", "fecha_hora": "2016-01-01T10:00:00", "reunion_id": ""},
        {"votacion_id": "7001", "fecha_hora": "2010-01-01T10:00:00", "reunion_id": ""},
    ]
    tables, stats = build(bundle, actas, votaciones, [_reunion("R11", "2026-11-26")])
    assert tables["votacion_videos"] == [
        {"votacion_id": 6083, "video_id": "p2", "segundo": 15794 - LEAD_S, "origen": "CALCULADO"},
        {"votacion_id": 7000, "video_id": "otra", "segundo": 500, "origen": "OFICIAL"},
    ]
    assert [(r["video_id"], r["reunion_id"], r["parte"], r["inicio_utc"]) for r in tables["reunion_videos"]] == [
        ("p1", "R11", 1, "2026-11-26T15:15:19Z"), ("p2", "R11", 2, "2026-11-27T03:09:25Z")]
    assert stats["por_anio"]["2010"]["SIN_VIDEO"] == 1


def test_collector_reads_grid_items_and_continuation_but_not_the_header():
    page = {
        "header": {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "HEADER"}}}},
        "contents": [
            {"richItemRenderer": {"content": {"videoRenderer": {"videoId": "a", "title": {"runs": [{"text": "SESIÓN "}, {"text": "1"}]}}}}},
            {"lockupViewModel": {"contentId": "b", "metadata": {"lockupMetadataViewModel": {"title": {"content": "COMISIÓN"}}}}},
            {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "NEXT"}}}},
        ],
    }
    assert list(collect._items(page)) == [("a", "SESIÓN 1"), ("b", "COMISIÓN"), "NEXT"]
    assert collect.ES_SESION.search("🇦🇷 SESIÓN ESPECIAL") and collect.ES_SESION.search("ASAMBLEA LEGISLATIVA")
    assert not collect.ES_SESION.search("COMISIÓN: PLENARIO")
