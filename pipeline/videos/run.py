"""Stage `videos`: session streams of the official channel → the video of each meeting and the second of each vote.

Inputs: `forum-data/hcdn_youtube_sesiones.json` (`python -m pipeline.videos.collect`), the raw actas
(`raw/hcdn/votaciones/actas.json`, for the official `video` field) and the normalized `votaciones`
and `reuniones`. Pure: no network, same inputs → same files.

Outputs (`forum-data/normalized/`):
- `reunion_videos`: one row per session stream; `reunion_id` and `parte` (1, 2… by start).
- `votacion_videos`: the second of the full session video where each vote is.
  `origen` = OFICIAL when the acta itself points into the session video (`video.inicio` > 1 s),
  CALCULADO when it is worked out from the clock: second = vote time − broadcast start − LEAD_S.
- `_videos_report.md`: coverage per year and the check of the calculation against the official seconds.

Why the clock works: `fecha_hora` is the close of the vote in Buenos Aires time (UTC−3, no DST since
2009) and YouTube keeps the UTC start of every broadcast. The archive runs a little behind the wall
clock (measured: the close lands 0–3 min after the official fragment ends), so the link opens LEAD_S
before the close to show the whole vote. A vote that falls outside every archive gets no row: past
~12 h YouTube archives a broadcast in parts and not every part is a stream of the channel.
"""
from __future__ import annotations

import csv
import json
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from pipeline import paths, votes
from pipeline.tables import TableSpec, write_table

ART = timezone(timedelta(hours=-3))
LEAD_S = 300                       # the link opens this long before the close of the vote
CAMARAS = {"DIPUTADOS", "ASAMBLEA"}
CONTIGUO = timedelta(minutes=15)   # two archives this close are parts of one broadcast

SPECS = {spec.name: spec for spec in (
    TableSpec("reunion_videos", ["video_id", "reunion_id", "parte", "titulo", "inicio_utc", "duracion"],
              {"parte": "int", "duracion": "int"}),
    TableSpec("votacion_videos", ["votacion_id", "video_id", "segundo", "origen"],
              {"votacion_id": "int", "segundo": "int"}),
)}


@dataclass(frozen=True)
class Video:
    id: str
    titulo: str
    inicio: datetime               # UTC start of the broadcast
    duracion: int                  # seconds of this archive

    @property
    def fin(self) -> datetime:
        return self.inicio + timedelta(seconds=self.duracion)

    @property
    def fecha_local(self) -> date:
        return self.inicio.astimezone(ART).date()


def load_videos(bundle: Mapping[str, Any]) -> list[Video]:
    return sorted((Video(v["id"], v["titulo"], datetime.fromisoformat(v["inicio"]).astimezone(timezone.utc), int(v["duracion"]))
                   for v in bundle["videos"]), key=lambda v: (v.inicio, v.id))


def cierre_utc(fecha_hora: str) -> datetime:
    """`fecha_hora` of a vote (naive, Buenos Aires) as UTC."""
    return datetime.fromisoformat(fecha_hora).replace(tzinfo=ART).astimezone(timezone.utc)


def ubicar(cierre: datetime, videos: Sequence[Video]) -> tuple[Video, int] | None:
    """The archive that contains the close of a vote and the second the link should open at.

    Consecutive parts overlap by a minute or two: the part where the vote sits furthest from either
    end wins, so the LEAD_S before the close is inside the same video."""
    best: tuple[float, Video, int] | None = None
    for video in videos:
        offset = (cierre - video.inicio).total_seconds()
        if 0 <= offset <= video.duracion:
            room = min(offset, video.duracion - offset)
            if best is None or room > best[0]:
                best = (room, video, max(0, int(offset) - LEAD_S))
    return None if best is None else (best[1], best[2])


def oficial(video: Mapping[str, Any] | None) -> tuple[str, int, int | None] | None:
    """(video id, first second, last second) when the acta points into a session video; the per-vote clips
    carry `inicio` 1."""
    video = video or {}
    if video.get("tipo") == "youtube" and video.get("id") and (video.get("inicio") or 0) > 1:
        return video["id"], int(video["inicio"]), int(video["fin"]) if video.get("fin") else None
    return None


def asignar_reuniones(videos: Sequence[Video], reunion_de_votos: Mapping[str, Counter[str]],
                      reuniones: Iterable[Mapping[str, str]]) -> dict[str, str]:
    """video id → reunion_id, by the first rule that decides:

    1. time overlap with the meeting's `inicio`–`fin` (most overlap wins; a stream that also shows the
       minority meeting before a session goes to the one it shows longer);
    2. its votes (the meeting most of the votes inside the archive belong to): the latest meetings,
       added from the diary covers, carry a bare date;
    3. continuity: a part that starts or ends within CONTIGUO of an assigned part is the same meeting
       (the first part of a long session often has no vote);
    4. its local date, when that date has exactly one meeting and no other video got it."""
    reuniones = [r for r in reuniones if r["camara"] in CAMARAS]
    asignado: dict[str, str] = {}
    for video in videos:
        solapes = [(_solape(video, r), r["reunion_id"]) for r in reuniones if len(r["inicio"]) > 10 and len(r.get("fin") or "") > 10]
        mejor = max(solapes, default=(0.0, ""))
        if mejor[0] > 0:
            asignado[video.id] = mejor[1]
        elif reunion_de_votos.get(video.id):
            asignado[video.id] = reunion_de_votos[video.id].most_common(1)[0][0]
    cambios = True
    while cambios:
        cambios = False
        for video in videos:
            if video.id in asignado:
                continue
            for otro in videos:
                if otro.id in asignado and (abs((video.inicio - otro.fin).total_seconds()) <= CONTIGUO.total_seconds()
                                           or abs((otro.inicio - video.fin).total_seconds()) <= CONTIGUO.total_seconds()):
                    asignado[video.id], cambios = asignado[otro.id], True
                    break
    con_video = set(asignado.values())
    por_fecha: dict[str, list[str]] = defaultdict(list)
    for reunion in reuniones:
        por_fecha[reunion["inicio"][:10]].append(reunion["reunion_id"])
    sin_asignar: dict[str, list[Video]] = defaultdict(list)
    for video in videos:
        if video.id not in asignado:
            sin_asignar[video.fecha_local.isoformat()].append(video)
    for fecha, pendientes in sin_asignar.items():
        candidatas = por_fecha.get(fecha, [])
        if len(pendientes) == 1 and len(candidatas) == 1 and candidatas[0] not in con_video:
            asignado[pendientes[0].id] = candidatas[0]
    return asignado


def _solape(video: Video, reunion: Mapping[str, str]) -> float:
    """Seconds the archive and the meeting (local `inicio`–`fin`) have in common."""
    desde = cierre_utc(reunion["inicio"])
    hasta = cierre_utc(reunion["fin"])
    return max(0.0, (min(video.fin, hasta) - max(video.inicio, desde)).total_seconds())


def build(bundle: Mapping[str, Any], actas_index: Sequence[Mapping[str, Any]], votaciones: Sequence[Mapping[str, str]],
          reuniones: Sequence[Mapping[str, str]]) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    videos = load_videos(bundle)
    video_oficial = {entry["id"]: oficial(entry.get("video")) for entry in actas_index}
    filas: list[dict[str, Any]] = []
    reunion_de_votos: dict[str, Counter[str]] = defaultdict(Counter)
    chequeo: list[float] = []                      # calculated close − official end of the fragment, where both exist
    por_anio: dict[str, Counter[str]] = defaultdict(Counter)
    for votacion in votaciones:
        vid = int(votacion["votacion_id"])
        anio = votacion["fecha_hora"][:4]
        por_anio[anio]["votaciones"] += 1
        lugar = ubicar(cierre_utc(votacion["fecha_hora"]), videos)
        if lugar and votacion["reunion_id"]:
            reunion_de_votos[lugar[0].id][votacion["reunion_id"]] += 1
        official = video_oficial.get(vid)
        if official and official[2] and lugar and lugar[0].id == official[0]:
            chequeo.append((cierre_utc(votacion["fecha_hora"]) - lugar[0].inicio).total_seconds() - official[2])
        origen = "OFICIAL" if official else "CALCULADO" if lugar else "SIN_VIDEO"
        if official:
            filas.append({"votacion_id": vid, "video_id": official[0], "segundo": official[1], "origen": origen})
        elif lugar:
            filas.append({"votacion_id": vid, "video_id": lugar[0].id, "segundo": lugar[1], "origen": origen})
        por_anio[anio][origen] += 1
    reunion_de = asignar_reuniones(videos, reunion_de_votos, reuniones)
    partes: dict[str, int] = Counter()
    reunion_videos = []
    for video in videos:
        reunion = reunion_de.get(video.id, "")
        if reunion:
            partes[reunion] += 1
        reunion_videos.append({"video_id": video.id, "reunion_id": reunion, "parte": partes[reunion] if reunion else "",
                               "titulo": video.titulo, "inicio_utc": video.inicio.isoformat().replace("+00:00", "Z"),
                               "duracion": video.duracion})
    filas.sort(key=lambda row: row["votacion_id"])
    stats = {"por_anio": por_anio, "chequeo": chequeo, "videos": len(videos),
             "videos_sin_reunion": [row for row in reunion_videos if not row["reunion_id"]]}
    return {"reunion_videos": reunion_videos, "votacion_videos": filas}, stats


def _read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def write_report(path: Path, stats: Mapping[str, Any], fetched: str) -> None:
    chequeo = sorted(stats["chequeo"])
    lines = ["# Videos de sesiones (YouTube)", "",
             f"Canal: youtube.com/@diputados.argentina, recolectado {fetched}. {stats['videos']} videos de sesión.",
             f"El link calculado abre {LEAD_S} s antes del cierre de la votación.", "",
             "## Cobertura por año", "", "| año | votaciones | oficial | calculado | sin video |", "| --- | ---: | ---: | ---: | ---: |"]
    for anio in sorted(stats["por_anio"]):
        c = stats["por_anio"][anio]
        if c["OFICIAL"] or c["CALCULADO"]:
            lines.append(f"| {anio} | {c['votaciones']} | {c['OFICIAL']} | {c['CALCULADO']} | {c['SIN_VIDEO']} |")
    lines += ["", "## Chequeo del cálculo", "",
              "Votaciones donde el acta oficial trae el segundo y el reloj también la ubica en el mismo video:",
              "diferencia = cierre calculado − fin oficial del fragmento (el archivo va atrás del reloj: debe dar 0 a pocos minutos).", ""]
    if chequeo:
        within = sum(1 for d in chequeo if 0 <= d <= LEAD_S)
        lines += [f"- pares: {len(chequeo)}; mediana {statistics.median(chequeo):.0f} s; mín {chequeo[0]:.0f} s; máx {chequeo[-1]:.0f} s",
                  f"- entre 0 y {LEAD_S} s (el link muestra la votación): {within} de {len(chequeo)}",
                  *[f"  - fuera de rango: {d:.0f} s" for d in chequeo if not 0 <= d <= LEAD_S]]
    else:
        lines.append("- sin pares para comparar")
    lines += ["", "## Videos sin reunión", ""]
    lines += [f"- {row['inicio_utc'][:10]} `{row['video_id']}` {row['titulo']}" for row in stats["videos_sin_reunion"]] or ["- ninguno"]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def run_videos(bundle_path: Path = paths.VIDEOS_BUNDLE_PATH, normalized: Path = paths.NORMALIZED_DIR,
               raw_file: Path = votes.RAW_FILE) -> dict[str, int]:
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    actas_index = json.loads(raw_file.read_text(encoding="utf-8"))["index"]
    tables, stats = build(bundle, actas_index, _read_csv(normalized / "votaciones.csv"), _read_csv(normalized / "reuniones.csv"))
    counts = {name: write_table(normalized, SPECS[name], rows) for name, rows in tables.items()}
    write_report(normalized / "_videos_report.md", stats, bundle.get("fetched", "")[:10])
    return counts
