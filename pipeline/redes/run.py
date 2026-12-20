"""Stage `redes`: `forum-data/wikidata_redes.json` → `persona_redes`.

Input: the candidates `python -m pipeline.redes.collect` stored, and the deputies in office with an official
profile (`persona_fichas`, stage `fichas`), whose birth date is what tells namesakes apart.

Outputs:
- `forum-data/raw/wikidata/redes/redes.json` (byte-exact copy) + `manifest.json`.
- `forum-data/normalized/persona_redes`: one account per persona and network.
- `forum-data/normalized/_redes_report.md`: coverage and everything that was left out, with the reason.

Wikidata is edited by anyone, so nothing is taken on trust: a person is linked only when the name and the
birth date (or the post) agree, with a single candidate; an account is published only when its user name has
the exact shape the network allows and is the only one left for that network. The URL is never read from the
source: the API builds it from the user name. Pure function of its inputs: no network, no clock.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Mapping, Sequence

from pipeline import paths
from pipeline.csvio import read_csv
from pipeline.fichas.run import fecha_local, write_if_changed
from pipeline.tables import TableSpec, write_table
from pipeline.text import normalize_key

SPEC = TableSpec("persona_redes", ["persona_id", "red", "usuario", "wikidata_id", "fecha_snapshot"], {"fecha_snapshot": "date"})

#: Network → shape of a user name, in display order. YouTube is a channel id or a handle (stored with "@").
REDES = {
    "x": re.compile(r"\w{1,15}", re.A),
    "instagram": re.compile(r"(?!.*\.\.)\w(?:[\w.]{0,28}\w)?", re.A),
    "facebook": re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9.-]{3,78}[A-Za-z0-9])", re.A),
    "tiktok": re.compile(r"[\w.]{1,23}\w", re.A),
    "youtube": re.compile(r"UC[\w-]{22}|@[\w-](?:[\w.-]{1,28}[\w-])", re.A),
    "linkedin": re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{1,98}[A-Za-z0-9])", re.A),
}
_CANAL = re.compile(r"UC[\w-]{22}", re.A)
#: Why a candidate is the person, best first. A candidate that only shares the name has no rule.
REGLAS = {1: "nacimiento exacto", 2: "diputado nacional sin nacimiento en Wikidata", 3: "diputado nacional, nacimiento coincide en dos de tres componentes"}

Persona = Mapping[str, Any]


def same_name(nombre: str, apellido: str, nombres: Sequence[str]) -> bool:
    """Some name of the item contains the other or is contained in it: two words or more, one of them from the surname."""
    propio, apellidos = set(normalize_key(nombre).split()), set(normalize_key(apellido).split())
    for otro in nombres:
        palabras = set(normalize_key(otro).split())
        comunes = palabras & propio
        if len(comunes) >= 2 and comunes & apellidos and comunes in (palabras, propio):
            return True
    return False


def regla(nacimiento: str, item: Persona) -> int | None:
    """Rule of `REGLAS` the item meets, or None when the birth date contradicts it or nothing confirms it."""
    fechas = item["nacimientos"]
    if nacimiento and nacimiento in fechas:
        return 1
    if not item["diputado_nacional"]:
        return None
    if not fechas:
        return 2
    if nacimiento and any(sum(a == b for a, b in zip(nacimiento.split("-"), fecha.split("-"))) == 2 for fecha in fechas):
        return 3
    return None


def cuentas_publicables(cuentas: Sequence[Mapping[str, Any]]) -> tuple[dict[str, str], list[str]]:
    """Network → the only account that can be published, and one line per account or network left out."""
    descartes: list[str] = []
    por_red: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for cuenta in cuentas:
        red, usuario = cuenta["red"], cuenta["usuario"]
        if cuenta["rango"] == "deprecated" or not cuenta["vigente"]:
            descartes.append(f"{red} `{usuario}`: {'marcada como obsoleta' if cuenta['rango'] == 'deprecated' else 'con fecha de fin'}")
        elif red not in REDES or not REDES[red].fullmatch(usuario):
            descartes.append(f"{red} {usuario!r}: usuario con forma inválida")
        else:
            por_red[red].append((cuenta["rango"], usuario))
    publicables: dict[str, str] = {}
    for red in REDES:
        candidatas = por_red.get(red, [])
        preferidas = [usuario for rango, usuario in candidatas if rango == "preferred"]
        usuarios = preferidas or [usuario for _, usuario in candidatas]
        if red == "youtube":       # the handle only counts when there is no channel id
            usuarios = [usuario for usuario in usuarios if _CANAL.fullmatch(usuario)] or usuarios
        unicos = {usuario.lower(): usuario for usuario in sorted(usuarios, reverse=True)}
        if len(unicos) > 1:
            descartes.append(f"{red}: varias cuentas ({', '.join(f'`{u}`' for u in sorted(unicos.values()))}), ninguna publicada")
        elif unicos:
            publicables[red] = next(iter(unicos.values()))
    return publicables, descartes


def build(bundle: Mapping[str, Any], personas: Sequence[Mapping[str, str]], fichas: Sequence[Mapping[str, str]],
          ) -> tuple[list[dict[str, str]], dict[str, Any]]:
    snapshot = fecha_local(bundle["fetched"])
    persona = {row["persona_id"]: row for row in personas}
    dudosos: list[str] = []
    elegido: dict[str, tuple[int, Persona]] = {}
    for ficha in sorted(fichas, key=lambda row: row["persona_id"]):
        pid, nacimiento = ficha["persona_id"], ficha["nacimiento"]
        quien = f"`{pid}` {persona[pid]['nombre_completo']} ({nacimiento or 'sin nacimiento'})"
        homonimos = [(regla(nacimiento, item), item) for item in bundle["personas"]
                     if same_name(persona[pid]["nombre_completo"], persona[pid]["apellido"], item["nombres"])]
        mejor = min((nivel for nivel, _ in homonimos if nivel), default=None)
        mejores = [item for nivel, item in homonimos if nivel == mejor] if mejor else []
        if len(mejores) == 1:
            elegido[pid] = (mejor, mejores[0])
        elif homonimos:
            motivo = f"{len(mejores)} candidatos con la misma regla" if mejores else "el nacimiento no coincide o nada confirma que sea la misma persona"
            detalle = ", ".join(f"`{item['wikidata_id']}` ({', '.join(item['nacimientos']) or 'sin nacimiento'})" for _, item in homonimos)
            dudosos.append(f"{quien}: {motivo}; {detalle}")
    duenios: dict[str, list[str]] = defaultdict(list)
    for pid, (_, item) in elegido.items():
        duenios[item["wikidata_id"]].append(pid)
    for qid, pids in duenios.items():
        if len(pids) > 1:
            dudosos.append(f"`{qid}`: corresponde a varias personas ({', '.join(f'`{pid}`' for pid in pids)}), ninguna vinculada")
            for pid in pids:
                del elegido[pid]

    rows: list[dict[str, str]] = []
    descartes: list[str] = []
    for pid, (_, item) in elegido.items():
        publicables, fuera = cuentas_publicables(item["cuentas"])
        rows += [{"persona_id": pid, "red": red, "usuario": usuario, "wikidata_id": item["wikidata_id"], "fecha_snapshot": snapshot}
                 for red, usuario in publicables.items()]
        descartes += [f"`{pid}` {persona[pid]['nombre_completo']} (`{item['wikidata_id']}`): {linea}" for linea in fuera]
    stats = {"snapshot": snapshot, "fichas": len(fichas), "vinculados": len(elegido), "reglas": Counter(nivel for nivel, _ in elegido.values()),
             "con_red": len({row["persona_id"] for row in rows}), "por_red": Counter(row["red"] for row in rows),
             "aproximados": [f"`{pid}` {persona[pid]['nombre_completo']}: `{item['wikidata_id']}` ({', '.join(item['nacimientos']) or 'sin nacimiento'})"
                             for pid, (nivel, item) in elegido.items() if nivel > 1],
             "dudosos": dudosos, "descartes": descartes}
    return rows, stats


def unpack(bundle_path: Path, raw_dir: Path) -> dict[str, Any]:
    """Copy the bundle byte-exact to `raw_dir/redes.json`, write its manifest and return it parsed."""
    raw = bundle_path.read_bytes()
    bundle = json.loads(raw)
    manifest = {"source": bundle["source"], "endpoint": bundle["endpoint"], "fetched": bundle["fetched"], "version": bundle["version"],
                "license": "CC0", "filename": "redes.json", "original": bundle_path.name, "bytes": len(raw),
                "sha256": hashlib.sha256(raw).hexdigest(), "personas": len(bundle["personas"])}
    write_if_changed(raw_dir / "redes.json", raw)
    write_if_changed(raw_dir / "manifest.json", (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    return bundle


def write_report(path: Path, stats: Mapping[str, Any], source: str) -> None:
    def lista(items: Sequence[str]) -> list[str]:
        return [f"- {item}" for item in items] or ["- ninguno"]

    lines = ["# Redes sociales de los diputados en ejercicio", "",
             f"Fuente: {source} (CC0), consultada el {stats['snapshot']}. La edita cualquiera: no es un dato oficial.", "",
             f"- diputados con ficha oficial: **{stats['fichas']}**; vinculados a un ítem de Wikidata: **{stats['vinculados']}**",
             *[f"  - {nombre}: {stats['reglas'][nivel]}" for nivel, nombre in REGLAS.items()],
             f"- con alguna red: **{stats['con_red']}**",
             *[f"  - {red}: {stats['por_red'][red]}" for red in REDES],
             "", "## Vinculados sin nacimiento exacto (para revisar)", "", *lista(stats["aproximados"]),
             "", "## Mismo nombre, sin vincular", "", *lista(stats["dudosos"]),
             "", "## Cuentas descartadas", "", *lista(stats["descartes"])]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def run_redes(bundle_path: Path = paths.REDES_BUNDLE_PATH, raw_dir: Path = paths.RAW_REDES_DIR,
              normalized: Path = paths.NORMALIZED_DIR) -> dict[str, int]:
    bundle = unpack(bundle_path, raw_dir)
    rows, stats = build(bundle, read_csv(normalized / "personas.csv"), read_csv(normalized / "persona_fichas.csv"))
    write_report(normalized / "_redes_report.md", stats, bundle["source"])
    return {SPEC.name: write_table(normalized, SPEC, rows)}
