"""`proyectos` and `leyes`: lean, typed views of the bills and enacted-laws files."""
from __future__ import annotations

import re
from collections import Counter
from typing import Sequence

from pipeline.core.audit import Audit
from pipeline.csvio import Row
from pipeline.text import iso_date

PROYECTO_COLUMNS = ["proyecto_id", "expediente", "tipo", "titulo", "fecha", "camara_origen",
                    "expediente_senado", "publicacion_id", "autor"]
LEY_COLUMNS = ["ley_numero", "proyecto_id", "expediente", "fecha_sancion", "camara_sancionadora",
               "primera_media_sancion", "segunda_media_sancion"]
_EXPEDIENTE = re.compile(r"^\d{4,5}-[A-Z]{1,3}-\d{4}$")
_CAMARAS = {"DIPUTADOS": "DIPUTADOS", "SENADO": "SENADO"}


def clean_expediente(raw: str, tabla: str, clave: str, audit: Audit) -> str:
    """Uppercase an expediente number ("0089-s-2018" → "0089-S-2018") and check its shape."""
    cleaned = raw.upper()
    if cleaned != raw:
        audit.fix(tabla, clave, "expediente_a_mayusculas", "expediente", raw, cleaned)
    if cleaned and not _EXPEDIENTE.match(cleaned):
        audit.issue(tabla, clave, "expediente_irregular", cleaned)
    return cleaned


def _camara(raw: str) -> str:
    return _CAMARAS[raw.upper()]


def build_proyectos(rows: Sequence[Row], audit: Audit) -> list[dict[str, object]]:
    """One row per bill. `expediente` is the Diputados file number, always present.

    `autor` is the single name the source publishes (first signer, "APELLIDO, NOMBRE",
    or an institution); it is kept verbatim and not linked to `personas` here.
    """
    proyectos = [{
        "proyecto_id": row["PROYECTO_ID"],
        "expediente": clean_expediente(row["EXP_DIPUTADOS"], "proyectos", row["PROYECTO_ID"], audit),
        "tipo": row["TIPO"], "titulo": row["TITULO"], "fecha": iso_date(row["PUBLICACION_FECHA"]),
        "camara_origen": _camara(row["CAMARA_ORIGEN"]),
        "expediente_senado": clean_expediente(row["EXP_SENADO"], "proyectos", row["PROYECTO_ID"], audit),
        "publicacion_id": row["PUBLICACION_ID"], "autor": row["AUTOR"],
    } for row in rows]
    return sorted(proyectos, key=lambda p: str(p["proyecto_id"]))


def build_leyes(rows: Sequence[Row], proyecto_ids: frozenset[str], audit: Audit) -> list[dict[str, object]]:
    """One row per enacted law; exact duplicate rows are dropped and logged."""
    counts = Counter(tuple(row.values()) for row in rows)
    leyes = []
    for values, times in sorted(counts.items()):
        row = dict(zip(rows[0].keys(), values))
        if times > 1:
            audit.fix("leyes", row["LEY"], "fila_duplicada_descartada", "", f"{times} filas idénticas", "1 fila")
        if row["PROYECTO_ID"] not in proyecto_ids:
            audit.issue("leyes", row["LEY"], "proyecto_inexistente", row["PROYECTO_ID"])
        leyes.append({
            "ley_numero": int(row["LEY"]), "proyecto_id": row["PROYECTO_ID"],
            "expediente": clean_expediente(row["EXPEDIENTE_INICIAL"], "leyes", row["LEY"], audit),
            "fecha_sancion": iso_date(row["SANCION_DEFINITIVA"]),
            "camara_sancionadora": _camara(row["CAMARA_SANCIONADORA"]),
            "primera_media_sancion": iso_date(row["PRIMERA_MEDIA_SANCION"]),
            "segunda_media_sancion": iso_date(row["SEGUNDA_MEDIA_SANCION"]),
        })
    leyes.sort(key=lambda ley: (ley["ley_numero"], str(ley["proyecto_id"])))
    for numero, times in sorted(Counter(ley["ley_numero"] for ley in leyes).items()):
        if times > 1:
            audit.issue("leyes", str(numero), "ley_numero_repetido", f"{times} filas distintas")
    return leyes
