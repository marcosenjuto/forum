"""Stage `fichas`: `forum-data/hcdn_diputados_fichas.json` → `persona_fichas` and `persona_comisiones`.

Input: the bundle `collector.js` saves from a browser tab on www.hcdn.gob.ar (the site rejects
non-browser clients). It is a snapshot of the deputies in office the day it was collected: the
site publishes no history, so nobody else has a row.

Outputs:
- `forum-data/raw/hcdn/fichas/fichas.json` (byte-exact copy) + `manifest.json`.
- `forum-data/normalized/persona_fichas`: occupation, birth date and official e-mail, one row per persona.
- `forum-data/normalized/persona_comisiones`: committees and post, chairs first. `comision_id` is the id
  of the open-data catalogue when the name is the same; joint and special committees are not in it.
- `forum-data/normalized/_fichas_report.md`: coverage and everything that did not fit.

A profile is linked by name + district + date (`IdentityResolver`); one that does not resolve to a
single persona is reported and left out, never guessed. Pure function of the bundle, the raw
catalogue and the normalized tables: no network, no clock.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from pipeline import paths
from pipeline.csvio import read_raw_csv
from pipeline.identity import IdentityResolver, MatchStatus
from pipeline.tables import TableSpec, write_table
from pipeline.text import normalize_key

ART = timezone(timedelta(hours=-3))
CATALOGO = "comisiones3.2.csv"

SPECS = {spec.name: spec for spec in (
    TableSpec("persona_fichas", ["persona_id", "slug", "profesion", "nacimiento", "email", "fecha_snapshot"],
              {"nacimiento": "date", "fecha_snapshot": "date"}),
    TableSpec("persona_comisiones", ["persona_id", "orden", "comision", "comision_id", "cargo"], {"orden": "int"}),
)}

#: Printed post → (gender-neutral name, rank). The site prints most posts in masculine whoever holds them.
_CARGOS = {"PRESIDENT": ("Presidencia", 0), "VICEPRESIDENT": ("Vicepresidencia", 1), "SECRETARI": ("Secretaría", 2), "VOCAL": ("Vocal", 3)}
_CARGO = re.compile(r"(?:(PRESIDENT|VICEPRESIDENT)[EA]|(SECRETARI)[OA]|(VOCAL))(?:\s*(\d+)\s*[ªº°]?)?", re.I)
_DESCONOCIDO = 4                   # rank of a post the table above does not know
_SLUG = re.compile(r"[\w.-]+", re.A)
_EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")


def parse_cargo(printed: str) -> tuple[str, tuple[int, int]]:
    """"SECRETARIO 2ª" → ("Secretaría 2ª", (2, 2)). An unknown post is kept as printed, ranked last."""
    match = _CARGO.fullmatch(printed.strip())
    if not match:
        return printed.strip(), (_DESCONOCIDO, 0)
    nombre, rango = _CARGOS[(match[1] or match[2] or match[3]).upper()]
    numero = int(match[4] or 0)
    return (f"{nombre} {numero}ª" if numero else nombre), (rango, numero)


def fecha_local(fetched: str) -> str:
    """Buenos Aires date of the collection timestamp (UTC)."""
    return datetime.fromisoformat(fetched.replace("Z", "+00:00")).astimezone(ART).date().isoformat()


def _iso(value: object) -> str | None:
    try:
        return date.fromisoformat(str(value)).isoformat()
    except ValueError:
        return None


def catalogo_ids(catalogo: Iterable[Mapping[str, str]]) -> dict[str, str]:
    """Normalized committee name → id; a name shared by several ids resolves to none of them."""
    ids: dict[str, set[str]] = defaultdict(set)
    for row in catalogo:
        ids[normalize_key(row["NOMBRE"])].add(row["ID"])
    return {clave: next(iter(found)) for clave, found in ids.items() if len(found) == 1}


def build(bundle: Mapping[str, Any], identity: IdentityResolver, catalogo: Iterable[Mapping[str, str]],
          ) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    snapshot = fecha_local(bundle["fetched"])
    on = date.fromisoformat(snapshot)
    ids = catalogo_ids(catalogo)
    problemas: list[str] = []                      # profiles left out or values discarded, one line each
    por_persona: dict[str, list[Mapping[str, Any]]] = defaultdict(list)
    metodos: Counter[str] = Counter()
    for ficha in bundle["fichas"]:
        quien = f"`{ficha['slug']}` {ficha['nombre']} ({ficha['distrito']})"
        if not _SLUG.fullmatch(ficha["slug"]):
            problemas.append(f"{quien}: slug inválido, ficha descartada")
            continue
        result = identity.match(ficha["nombre"], ficha["distrito"], on)
        if result.status is not MatchStatus.MATCHED or result.persona_id is None:
            candidatos = ", ".join(f"`{c.persona_id}` {c.nombre_completo}" for c in result.candidates) or "ninguno"
            problemas.append(f"{quien}: {result.status.value}, ficha descartada; candidatos: {candidatos}")
            continue
        metodos[result.method or ""] += 1
        por_persona[result.persona_id].append(ficha)

    fichas: list[dict[str, Any]] = []
    comisiones: list[dict[str, Any]] = []
    sin_id: Counter[str] = Counter()
    cargos_desconocidos: Counter[str] = Counter()
    for persona_id in sorted(por_persona):
        if len(por_persona[persona_id]) > 1:
            slugs = ", ".join(f"`{f['slug']}`" for f in por_persona[persona_id])
            problemas.append(f"`{persona_id}`: varias fichas para la misma persona ({slugs}), todas descartadas")
            continue
        ficha = por_persona[persona_id][0]
        nacimiento, email = _iso(ficha.get("nacimiento")), ficha.get("email") or None
        if ficha.get("nacimiento") and nacimiento is None:
            problemas.append(f"`{ficha['slug']}`: fecha de nacimiento ilegible ({ficha['nacimiento']!r}), queda vacía")
        if email and not _EMAIL.fullmatch(email):
            problemas.append(f"`{ficha['slug']}`: email ilegible ({email!r}), queda vacío")
            email = None
        fichas.append({"persona_id": persona_id, "slug": ficha["slug"], "profesion": ficha.get("profesion") or None,
                       "nacimiento": nacimiento, "email": email, "fecha_snapshot": snapshot})
        filas = []
        for item in ficha["comisiones"]:
            if not item["comision"] or not item["cargo"]:
                problemas.append(f"`{ficha['slug']}`: comisión incompleta ({item['comision']!r}, {item['cargo']!r}), descartada")
                continue
            cargo, rango = parse_cargo(item["cargo"])
            cargos_desconocidos[item["cargo"]] += rango[0] == _DESCONOCIDO
            comision_id = ids.get(normalize_key(item["comision"]))
            sin_id[item["comision"]] += comision_id is None
            filas.append((rango, normalize_key(item["comision"]), {"comision": item["comision"], "comision_id": comision_id, "cargo": cargo}))
        filas.sort(key=lambda fila: (fila[0], fila[1], fila[2]["cargo"]))
        comisiones += [{"persona_id": persona_id, "orden": orden, **fila} for orden, (_, _, fila) in enumerate(filas, start=1)]

    con_ficha = {row["persona_id"] for row in fichas}
    en_ejercicio = {seat.persona_id: seat.nombre_completo for seat in identity.in_office(on)}
    stats = {
        "snapshot": snapshot, "recolectadas": len(bundle["fichas"]), "fichas": len(fichas), "en_ejercicio": len(en_ejercicio),
        "metodos": metodos, "problemas": problemas,
        "con": {campo: sum(1 for row in fichas if row[campo]) for campo in ("profesion", "nacimiento", "email")},
        "con_comisiones": len({row["persona_id"] for row in comisiones}), "comisiones": len({row["comision"] for row in comisiones}),
        "sin_id": +sin_id, "cargos_desconocidos": +cargos_desconocidos,
        "sin_ficha": sorted((pid, nombre) for pid, nombre in en_ejercicio.items() if pid not in con_ficha),
    }
    return {"persona_fichas": fichas, "persona_comisiones": comisiones}, stats


def _write_if_changed(path: Path, data: bytes) -> None:
    if not path.exists() or path.read_bytes() != data:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def unpack(bundle_path: Path, raw_dir: Path) -> dict[str, Any]:
    """Copy the bundle byte-exact to `raw_dir/fichas.json`, write its manifest and return it parsed."""
    raw = bundle_path.read_bytes()
    bundle = json.loads(raw)
    manifest = {"source": bundle["source"], "endpoint": bundle["endpoint"], "fetched": bundle["fetched"], "version": bundle["version"],
                "filename": "fichas.json", "original": bundle_path.name, "bytes": len(raw),
                "sha256": hashlib.sha256(raw).hexdigest(), "fichas": len(bundle["fichas"])}
    _write_if_changed(raw_dir / "fichas.json", raw)
    _write_if_changed(raw_dir / "manifest.json", (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    return bundle


def write_report(path: Path, stats: Mapping[str, Any], source: str) -> None:
    def lista(items: Sequence[str]) -> list[str]:
        return [f"- {item}" for item in items] or ["- ninguno"]

    total = stats["fichas"]
    lines = ["# Fichas oficiales de diputados", "",
             f"Fuente: {source}/diputados/, foto al {stats['snapshot']}.", "",
             f"- fichas recolectadas: **{stats['recolectadas']}**; vinculadas a una persona: **{total}** "
             f"({', '.join(f'{m} {n}' for m, n in sorted(stats['metodos'].items())) or 'ninguna'})",
             f"- diputados en ejercicio ese día según el padrón: **{stats['en_ejercicio']}**",
             *[f"- con {campo}: **{n}** de {total}" for campo, n in stats["con"].items()],
             f"- con comisiones: **{stats['con_comisiones']}** de {total} ({stats['comisiones']} comisiones distintas)",
             "", "## Fichas o valores descartados", "", *lista(stats["problemas"]),
             "", "## En ejercicio sin ficha", "", *lista([f"`{pid}` {nombre}" for pid, nombre in stats["sin_ficha"]]),
             "", "## Comisiones sin id en el catálogo de datos abiertos", "",
             *lista([f"{nombre} ({n})" for nombre, n in sorted(stats["sin_id"].items())]),
             "", "## Cargos desconocidos (se conservan como están impresos)", "",
             *lista([f"{cargo} ({n})" for cargo, n in sorted(stats["cargos_desconocidos"].items())])]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def run_fichas(bundle_path: Path = paths.FICHAS_BUNDLE_PATH, raw_dir: Path = paths.RAW_FICHAS_DIR,
               normalized: Path = paths.NORMALIZED_DIR, catalogo: Path = paths.RAW_CKAN_DIR / CATALOGO) -> dict[str, int]:
    bundle = unpack(bundle_path, raw_dir)
    tables, stats = build(bundle, IdentityResolver.from_normalized(normalized), read_raw_csv(catalogo).rows)
    counts = {name: write_table(normalized, SPECS[name], rows) for name, rows in tables.items()}
    write_report(normalized / "_fichas_report.md", stats, bundle["source"])
    return counts
