"""Collect the social media accounts Wikidata has for Argentine deputies → `forum-data/wikidata_redes.json`.

    python -m pipeline.redes.collect
    python -m pipeline.redes.collect --cafile "C:/Program Files/Git/mingw64/ssl/certs/ca-bundle.crt"

The only networked step of stage `redes` (the stage itself is a pure function of this file and the
normalized tables). Run it after `stage fichas`: the candidates are every national deputy in Wikidata
(P39 = Q18229570) plus the Argentine citizens born the same day as a deputy in `persona_fichas`, since
many deputies are there without the post. Nobody is matched here: names, birth dates and accounts are
stored as they come.

The query service limits clients: 5 s between queries, batches of 400 items, and a 429/5xx waits what
`Retry-After` says. TLS is always verified. Python on Windows reads the system store, where an expired
root can make the check fail for a valid site: `--cafile` verifies against that bundle alone (the one Git
for Windows ships is enough).
"""
from __future__ import annotations

import argparse
import json
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable

from pipeline import paths
from pipeline.csvio import read_csv

ENDPOINT = "https://query.wikidata.org/sparql"
HEADERS = {"User-Agent": "forum-pipeline/1.0 (open data collector; python-urllib)", "Accept": "application/sparql-results+json"}
PAUSE_S = 5
RETRY_S = 60                       # when the server gives no usable Retry-After
ATTEMPTS = 6
BATCH = 400
DIPUTADO_NACIONAL = "Q18229570"
ARGENTINA = "Q414"
#: Wikidata property → network. P11245 is the YouTube handle (stored with "@"); P2397, the channel id.
PROPIEDADES = {"P2002": "x", "P2003": "instagram", "P2013": "facebook", "P7085": "tiktok", "P2397": "youtube",
               "P11245": "youtube", "P6634": "linkedin"}
_FECHA = re.compile(r"\d{4}-\d{2}-\d{2}")

Row = dict[str, str]
Query = Callable[[str], list[Row]]


def _retry_after(value: str | None) -> int:
    return int(value) if value and value.isdigit() else RETRY_S


def sparql(query: str, context: ssl.SSLContext) -> list[Row]:
    """Rows of a query as {variable: value}; waits and retries when the service asks for it."""
    data = urllib.parse.urlencode({"query": query, "format": "json"}).encode()
    for attempt in range(1, ATTEMPTS + 1):
        try:
            with urllib.request.urlopen(urllib.request.Request(ENDPOINT, data=data, headers=HEADERS), timeout=90, context=context) as response:
                bindings = json.load(response)["results"]["bindings"]
            time.sleep(PAUSE_S)
            return [{name: cell["value"] for name, cell in row.items()} for row in bindings]
        except urllib.error.HTTPError as error:
            if attempt == ATTEMPTS or (error.code != 429 and error.code < 500):
                raise
            wait = _retry_after(error.headers.get("Retry-After"))
        except TimeoutError:
            if attempt == ATTEMPTS:
                raise
            wait = RETRY_S
        print(f"redes: wikidata asked to slow down, waiting {wait} s", flush=True)
        time.sleep(wait)
    raise AssertionError("unreachable")


def _qid(uri: str) -> str:
    return uri.rsplit("/", 1)[-1]


def gather(query: Query, nacimientos: Iterable[str]) -> list[dict[str, Any]]:
    """Every candidate with its names, birth dates (day precision only) and accounts, sorted by id."""
    diputados = {_qid(r["x"]) for r in query(f"SELECT DISTINCT ?x WHERE {{ ?x p:P39/ps:P39 wd:{DIPUTADO_NACIONAL} }}")}
    if not diputados:
        raise RuntimeError("wikidata returned no deputies: the query or the item changed")
    fechas = " ".join(f'"{f}T00:00:00Z"^^xsd:dateTime' for f in sorted(set(nacimientos)) if _FECHA.fullmatch(f))
    coetaneos = {_qid(r["x"]) for r in query(
        f"SELECT DISTINCT ?x WHERE {{ VALUES ?d {{ {fechas} }} ?x wdt:P569 ?d; wdt:P27 wd:{ARGENTINA}. }}")} if fechas else set()
    found: dict[str, dict[str, Any]] = {qid: {"nombres": set(), "nacimientos": set(), "cuentas": set()} for qid in diputados | coetaneos}
    ids = sorted(found)
    propiedades = " ".join(f'(p:{p} ps:{p} "{p}")' for p in PROPIEDADES)
    for start in range(0, len(ids), BATCH):
        values = "VALUES ?x { " + " ".join(f"wd:{qid}" for qid in ids[start:start + BATCH]) + " }"
        for row in query(f'SELECT ?x ?n WHERE {{ {values} ?x rdfs:label|skos:altLabel ?n. FILTER(LANG(?n) IN ("es", "en", "mul")) }}'):
            found[_qid(row["x"])]["nombres"].add(row["n"])
        for row in query(f"SELECT ?x ?d WHERE {{ {values} ?x p:P569/psv:P569 [wikibase:timeValue ?d; wikibase:timePrecision 11]. }}"):
            found[_qid(row["x"])]["nacimientos"].add(row["d"][:10])
        for row in query(f"SELECT ?x ?prop ?u ?rango ?fin WHERE {{ {values} VALUES (?p ?ps ?prop) {{ {propiedades} }} "
                         "?x ?p ?st. ?st ?ps ?u; wikibase:rank ?rango. OPTIONAL { ?st pq:P582 ?fin } }"):
            usuario = row["u"].strip()
            if row["prop"] == "P11245":
                usuario = "@" + usuario.removeprefix("@")
            rango = row["rango"].rsplit("#", 1)[-1].removesuffix("Rank").lower()
            found[_qid(row["x"])]["cuentas"].add((PROPIEDADES[row["prop"]], usuario, rango, "fin" not in row))
    return [{"wikidata_id": qid, "nombres": sorted(data["nombres"]), "nacimientos": sorted(data["nacimientos"]),
             "diputado_nacional": qid in diputados,
             "cuentas": [dict(zip(("red", "usuario", "rango", "vigente"), cuenta)) for cuenta in sorted(data["cuentas"])]}
            for qid, data in sorted(found.items(), key=lambda item: int(item[0][1:]))]


def collect(bundle_path: Path = paths.REDES_BUNDLE_PATH, normalized: Path = paths.NORMALIZED_DIR, cafile: str | None = None) -> dict[str, int]:
    context = ssl.create_default_context(cafile=cafile)
    nacimientos = [row["nacimiento"] for row in read_csv(normalized / "persona_fichas.csv") if row["nacimiento"]]
    personas = gather(lambda query: sparql(query, context), nacimientos)
    bundle = {"source": "https://www.wikidata.org", "endpoint": ENDPOINT, "fetched": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "version": 1, "personas": personas}
    bundle_path.write_text(json.dumps(bundle, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    return {"personas": len(personas), "diputados": sum(p["diputado_nacional"] for p in personas),
            "con_cuentas": sum(bool(p["cuentas"]) for p in personas)}


def main(argv: list[str] | None = None) -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(prog="python -m pipeline.redes.collect", description=__doc__.splitlines()[0])
    parser.add_argument("--cafile", help="verify TLS against this PEM bundle instead of the system store")
    args = parser.parse_args(argv)
    stats = collect(cafile=args.cafile)
    print(f"redes: {paths.REDES_BUNDLE_PATH}")
    for name, value in stats.items():
        print(f"  {name:<12}{value:>6}")


if __name__ == "__main__":
    main()
