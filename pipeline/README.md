# pipeline — deterministic ingestion for the Diputados observatory

Replaces the old ETL (`backend/src/etl`). It turns the official open data of the
Cámara de Diputados (datos.hcdn.gob.ar, CKAN) into normalized, validated files.
A later stage loads those files into Postgres; this package never touches a database.

```
.venv/Scripts/python.exe -m pip install -r pipeline/requirements.txt
.venv/Scripts/python.exe -m pipeline run core          # unpack → profile → normalize_core
.venv/Scripts/python.exe -m pytest pipeline/tests      # unit tests + validation of the outputs
.venv/Scripts/python.exe -m pipeline stage normalize_core   # a single stage
.venv/Scripts/python.exe -m pipeline run all                # core → votes → fichas → redes → videos → analytics → speeches_join → caveats (see below)
```

Everything is a pure function of `forum-data/hcdn_datos_abiertos_bundle.json`: no
network, no clock, no randomness. Re-running produces byte-identical files (CSV and
Parquet). Data lives in `forum-data/` (git-ignored; override with `FORUM_DATA`).

## Stages

| stage | input | output |
| --- | --- | --- |
| `unpack` | `forum-data/hcdn_datos_abiertos_bundle.json` | `forum-data/raw/hcdn/ckan/<file>` (byte-exact) + `manifest.json` (CKAN metadata, size, sha256). Files already identical on disk are not rewritten. |
| `profile` | raw files + manifest | `forum-data/raw/hcdn/ckan/PROFILE.md`: per file rows/columns/encoding/delimiter/null rates/date ranges/distinct counts, plus a deep dive on `diputados2.1.csv`, the period-suffix check and the evidence for the `sesiones` date offset. |
| `normalize_core` | raw files + manifest | `forum-data/normalized/*.csv` (UTF-8, LF, ISO dates) and `*.parquet` (typed) when pyarrow is installed. |

Encoding and delimiter are detected per file (`csvio.py`), never assumed.

## Output tables (`forum-data/normalized/`)

| table | key | notes |
| --- | --- | --- |
| `personas` | `persona_id` | HCDN id (`HCDN1136`). `nombre_completo` = "APELLIDO, NOMBRE" as published; `nombre_clave` = comparison key (no accents, uppercase, no punctuation). |
| `persona_id_alias` | `persona_id_alias` | Official ids retired because the roster gave a second id to a returning deputy: `persona_id_alias` → `persona_id` (canonical = the older id), with the shared `foto_code` and the `justificacion`. Curated in `pipeline/core/persona_ids_fusionados.csv` and applied to the roster rows before anything is built, so `mandatos` / `membresias_bloque` of the alias belong to the canonical persona. Keep it to resolve old ids in URLs. |
| `mandatos` | `mandato_id` = `<persona_id>-<year of inicio>` | One row per mandate (the source repeats it once per bloc interval). `inicio`/`fin` are the **nominal** term (10 Dec → 9 Dec), `juramento`/`cese` as published, `desde`/`hasta` the **effective** time in office (see below). |
| `distritos` | `distrito_id` = ISO 3166-2 code (`AR-C`) | 24 districts, canonical name, `bancas` (sums to 257). |
| `distrito_alias` | `alias` | Every spelling found in the data plus predefined ones ("C.A.B.A.", "CABA", "Capital Federal", "CIUDAD DE BUENOS AIRES", …). An unmapped spelling aborts the run. |
| `bloques` | `bloque_id` = slug of the key | Canonical name = most accented, then most frequent spelling. |
| `bloque_alias` | `alias` | Raw spelling → `bloque_id`, with the files where it appears. |
| `membresias_bloque` | (`persona_id`, `bloque_id`, `inicio`) | Dated bloc history. `mandato_id` = mandate containing the interval (empty for the reported orphans). Intervals are closed. |
| `interbloques`, `membresias_interbloque` | `interbloque_id`; (`interbloque_id`, `persona_id`) | **Current snapshot only**: `es_snapshot=true`, `fecha_snapshot` = `last_modified` of the composition file. No history exists upstream. |
| `periodos` | `periodo_id` (`HCDN144O`) | `tipo` decoded from the suffix: O = ordinario, D = prorroga, E = extraordinario. |
| `reuniones` | `reunion_id` = `PERIODO_ID` (`HCDN144R07`) | `camara` DIPUTADOS / ASAMBLEA; `sesion_no` null when the source says 0; **dates corrected by +2 days** (see caveats). |
| `proyectos` | `proyecto_id` | `expediente` (Diputados number, always present, e.g. `3157-D-2024`), `tipo`, `titulo`, `fecha` (publication), `camara_origen`, `expediente_senado`, `publicacion_id`, `autor` (verbatim, single name). |
| `leyes` | `ley_numero` (one reported exception) | `proyecto_id`, `expediente`, `fecha_sancion`, `camara_sancionadora`, half-sanction dates. |

Review and audit files (CSV only):

| file | content |
| --- | --- |
| `_fixes.csv` | Every value changed or row dropped: table, key, rule, field, original, new, reason. |
| `_issues.csv` | Every violation found and **left as is**. Tests assert that what breaks a rule is exactly what is listed here. |
| `_bancas_desvios.csv` | Date ranges where seats per district differ from the legal apportionment. |
| `bloques_review.csv` | Candidate bloc merges (`prefijo`, `mismas_palabras`, `similar`) and printed names that match no bloc (`sin_resolver`, e.g. `LLA`, `UXP`). Nothing here is merged automatically. |
| `reuniones_reconciliacion.csv` | Disagreements between `sesiones` and `diarios-de-sesiones`. |

## Rules worth knowing

**Effective mandate interval.** `hasta = cese`. `desde = inicio` when the oath is
missing or not later than `inicio`; otherwise `desde = juramento`, except for
replacements sworn at a preparatory session (1–9 December of an odd year), who
start on 10 December. With this rule no person has overlapping mandates and the
chamber counts 257 on most days; with the nominal dates neither holds.

**Blocs.** Spellings are unified only if equal after removing case, accents and
punctuation (204 raw names in the history → 201). Renames, abbreviations and names
truncated at 60 characters stay separate and go to `bloques_review.csv`.

**Fixes applied** (all logged): bloc intervals with `fin < inicio` dropped; an
interval nested in a longer one of the same person and bloc dropped; an interval
that starts in office and runs past `cese` trimmed to `cese`; time of day removed
from bloc dates; exact duplicate law rows dropped; expediente upper-cased;
`reuniones` dates shifted by the measured offset; a meeting end earlier than its
start set to null.

**Reported, not fixed:** bloc intervals outside every mandate of the person; bloc
intervals starting on the nominal `inicio` before a late oath; a law number with two
different sanction rows; an overlapping `prorroga` period; an irregular meeting id.

## Data-quality caveats

- `diputados2.1.csv` only has mandates starting on or after 2007-12-10. The
  2005–2009 cohort is missing, so the chamber is half empty before 2009-12-10 and
  nothing exists before 2007-12-10.
- `sesiones3.4.csv` publishes every date two days early. The offset is measured
  against `diarios-de-sesiones` on each run (and the run aborts if no offset has
  ≥ 90 % support). It is confirmed for periods 126–140 by the diaries and for
  129–137 by the roll-call headers; for 141–144 it is extrapolated, supported by
  every opening assembly landing on 1 March and by the weekday distribution.
- FIN, CESE and BLOQUE_FIN are never null: open-ended rows carry the scheduled end.
- JURAMENTO is null for most of the 2025 cohort.
- Consecutive bloc intervals often share their boundary day (`fin` = next `inicio`),
  and a few one-day intervals coincide with the start of the next one. When looking
  up the bloc on a date, prefer the interval that starts last.
- Seat counts above 257 (never more than +2) come from the source and are listed in
  `_bancas_desvios.csv`; large negative runs right after 10 December of 2015 and 2019
  match replacements being sworn in weeks later.
- `diarios-de-sesiones` has no chamber column and stops in March 2022; periods
  120–125 exist only there and are not in `reuniones`.
- `sesiones3.4.csv` lags months behind the sittings (on 2026-12-19 it still ends at
  HCDN144R07, 2026-09-09) and `periodos` stops at the end of the ordinary period.
  A diary PDF dated after the last meeting of `sesiones`, whose number is not in it,
  adds that meeting from its cover: number, kind, sitting number and date, with
  `inicio` as a bare date and `fin` empty (the cover prints no time). Each such row
  is listed in `_issues.csv` as `reunion_solo_en_diario`; once CKAN publishes the
  meeting its row wins. The period comes from the cover or, when the cover omits it,
  from the March-to-February year.
- `proyectos.autor` is a single name (first signer or an institution), not linked
  to `personas`.

## Identity helper (`pipeline/identity.py`)

For sources that print names instead of ids (the roll-call votes of stage 2).

```python
from datetime import date
from pipeline.identity import BlocResolver, IdentityResolver, MatchStatus

identity = IdentityResolver.from_normalized()
result = identity.match("AJMECHET, SABRINA", "C.A.B.A.", date(2024, 6, 1))
if result.status is MatchStatus.MATCHED:
    persona_id = result.persona_id        # result.method says how it matched
else:
    review = result.candidates            # AMBIGUOUS or NOT_FOUND: never a guess

BlocResolver.from_normalized().resolve("Ucr - Union Civica Radical")  # → "ucr-union-civica-radical"
```

Only people with a mandate covering the date (± `tolerance_days`, default 15) in
the given province are considered. Accepted methods, strongest first: `exact`,
`given_names_prefix`, `token_subset`, `surname_only`. Several people at the best
method → `AMBIGUOUS`; spelling-distance hits are returned as `fuzzy` candidates
under `NOT_FOUND`; an unrecognized province is `NOT_FOUND`, not a wider search.
`BlocResolver` returns `None` for abbreviations and renames.

## Layout

```
pipeline/
  __main__.py      CLI
  paths.py         data locations
  unpack.py        stage unpack
  profile.py       stage profile
  csvio.py text.py tables.py   CSV dialect detection, text/date helpers, CSV+Parquet writers
  identity.py      name → persona_id, printed bloc → bloque_id
  core/            stage normalize_core: audit, distritos, legisladores, bloques,
                   interbloques, sesiones, proyectos, run (orchestration + table specs)
  tests/           unit tests and validation of the produced files
```

## Stage `speeches` (`pipeline/speeches/`)

Speaking turns, summary items and attendance out of the Diario de Sesiones PDFs
in `forum-data/pdf/` (`diario_*.pdf`; `*_test.pdf` is skipped).

```
.venv/Scripts/python.exe -m pipeline stage speeches [--years 2024 2025] [--limit N] [--workers N] [--extract-only]
```

- `--extract-only` only fills the layout cache (`forum-data/cache/speeches/<sha256>.v<N>.json.gz`,
  one file per PDF, keyed by the content of the PDF and the layout version), so the slow step can
  be run in chunks (`--years …`) and resumed. Cold extraction of the 335 PDFs takes about 7 minutes;
  the stage from a warm cache about 2.5.
- The tables are rewritten whole on every run: run without `--years`/`--limit` for the real output.
- Needs the core tables (`personas`, `mandatos`, `reuniones`, `proyectos`, `distritos`).

| table | rows | key |
| --- | --- | --- |
| `diarios` | one per PDF | `fuente_pdf`; `diario_id` = `reunion_id`, or the file stem when unlinked |
| `intervenciones` | one per speaking turn | `intervencion_id` = `<diario_id>-<orden, 5 digits>` |
| `temas` | one per SUMARIO item (`numero` like `22.B.IV`) | `tema_id` = `<diario_id>-T<orden>` |
| `tema_expedientes` | file numbers quoted by an item, `NNNN-D-YYYY`, with `proyecto_id` | |
| `asistencia` | one per name of the printed roster | |

`_speeches_report.md` (same folder) has the per-year numbers, the unresolved names and the limitations.

Rules: the PDFs are read character by character (pypdfium2) because turns, stage directions and
inserted documents differ only in type size and weight. A turn opens at an indented body-size
paragraph with a bold `Sr./Sra. X. –` label; small indented blocks opened by a dash are stage
directions (kept as `[…]`, not counted in `palabras`), except nominal vote lists, which are dropped;
other small type is an inserted document and is skipped; the record ends at `APÉNDICE`.
A speaker is resolved only when the chain surname → initials → gender → present in the roster →
announced district leaves exactly one deputy in office; otherwise `persona_id` is empty and
`match_metodo` / `match_candidatos` say why (`ambiguo`, `iniciales_no_coinciden`, `sin_candidatos`).

Provisional versions ("VERSIÓN TAQUIGRÁFICA PROVISORIA", published before the diary): one
justified column, so the layout reads them without looking for gutters; nothing is bold and the
label line is not indented, so a line opening with a label starts the turn. They print no
SUMARIO: each centred `- N -` and its title make a top-level `temas` item, whose Orden del Día
and file numbers come from the title and the first turn of the section (a "(Continuación)"
section takes those of the item it continues; a "MOCIÓN DE ORDEN" whose first four turns
ask to set the rules aside gets "[apartamiento del reglamento solicitado por <deputy>]", so
the API can match the roll call by the requester's surname). The cover prints no period. When the diary
replaces the provisional PDF on the HCDN site, download it under the same name and rerun.

Code: `layout.py` (characters → lines in reading order), `extract.py` (PDF + cache), `parse.py`
(cover, roster, summary, turns), `resolve.py` (speakers), `run.py` (tables), `report.py`, `cli.py`.

## Stage `votes` (`pipeline/votes/`)

Roll-call votes harvested from votaciones.hcdn.gob.ar (`forum-data/hcdn_votaciones_actas.json`,
3,160 actas, 809,293 rows, 1993-06 → 2026-12). No network; stdlib only.

```
.venv/Scripts/python.exe -m pipeline stage votes        # after `run core`
.venv/Scripts/python.exe -m pipeline run all            # core → votes → fichas → redes → videos → analytics → speeches_join → caveats
```

It first copies the harvest byte-exact to `forum-data/raw/hcdn/votaciones/actas.json` with a
`manifest.json` (sha256, size, counts); the original file is left in place. Then it writes:

| table | key | notes |
| --- | --- | --- |
| `votaciones` | `votacion_id` (official acta id) | `periodo`, `reunion_no`, `numero`, `reunion_id` (nullable FK, periodo + reunión validated by date window), `fecha_hora`, `anio`, `titulo`, `tipo` NOMINAL/SIGNOS, `resultado` (index code decoded with the header text), `tipo_mayoria`, `base_mayoria`, `presidente_nombre`, `presidente_persona_id`, header totals `afirmativos`/`negativos`/`abstenciones`/`ausentes`/`sin_votar`, `presentes`, `quorum`, `margen`, `orden_dia`, `observaciones`, `detalle`, `n_expedientes`, `pdf_url`, `fuente_url`, `video_url`. |
| `votos` | (`votacion_id`, `orden`); (`votacion_id`, `persona_id`) unique when not null | `bloque_id` = **effective bloc**: the roster's (`membresias_bloque`) when the persona is official and exactly one membership covers the vote date (two intervals sharing only that boundary day count as one, the later wins), else the printed one — except that the printed bloc is kept when it is the persona's *next* roster bloc and that membership starts within 30 days after the vote (roster lag) or when `pipeline/votes/bloque_overrides_curados.csv` says so; `bloque_fuente` = PADRON / IMPRESO / IMPRESO_ADELANTADO / IMPRESO_CURADO says which; `bloque_id_impreso` = bloc printed on the vote, always kept; `bloque_padron_id` = the roster bloc that day (null when there is not exactly one); `valor` ∈ AFIRMATIVO, NEGATIVO, ABSTENCION, AUSENTE, PRESIDENTE, SIN_VOTAR; `nombre_impreso`, `bloque_impreso`, `foto_code`, `match_metodo`, `es_placeholder`. |
| `votacion_expedientes` | (`votacion_id`, `expediente`) | Expedientes cited in the title or the site's search text, normalized like `proyectos.expediente`; `proyecto_id` when it resolves (`proyectos` starts in 2008). |
| `persona_codigos` | (`persona_id`, `foto_code`) | The site's per-deputy code. One code → one persona (the roster's duplicate ids are merged in core, see `persona_id_alias`). |
| `mandatos_derivados` | `mandato_derivado_id` | Runs of consecutive roll listings (first/last vote, district) that official `mandatos` do not fully cover: all of a derived persona's, and the pre-roster stretches of official ones. Official `mandatos` is untouched. |
| `personas` (rewritten) | `persona_id` | Adds `origen` = OFICIAL / DERIVADA, appends the derived personas (`DER-<10 hex>`, no `genero`) and adds `revision_pendiente` (true when the persona was built with a curated merge of `confianza` = SUPUESTO; the UI should flag those profiles). |
| `bloques`, `bloque_alias`, `bloques_review` (rewritten) | | Printed blocs unknown to the roster are added (`bloque_alias.origen` = `votaciones` or `votaciones:curado`). `bloques.es_basura` = true for printed values that are not blocs (`pipeline/votes/bloques_basura.csv`: `TEST1`, `Bloque Sin Definir`); their rows are kept, the API should hide them. `bloques.familia` (nullable text, `pipeline/votes/bloque_familias.csv`) groups renamed / successor blocs for presentation only (stable colour across FPV-PJ → Frente de Todos → Unión por la Patria, PRO, UCR, the Frente de Izquierda blocs); analytics never use it. Curated overrides are listed in `bloques_review.csv` (`override_curado`). |

Review files: `personas_review.csv` (same or similar names not merged, and one `merge_curado_supuesto` row per
persona awaiting confirmation), `_votes_issues.csv` (every discrepancy left as is: header ≠ rows, votes outside a mandate, …) and
`_votes_report.md` (per-year identity table, `reuniones` date check, bloc source per year and the largest printed → roster remappings, decisions).

Rules:

- **Identity**, never a silent guess: (1) the site keys rows by deputy (`foto_code`, or one spelling per
  deputy when there is no code); each such unit is looked up in the roster with `IdentityResolver` on every
  (district, date); one agreed persona → the whole unit, including rows before the roster starts
  (`match_metodo` = `foto_code`); (2) units unknown to the roster are merged only with an identical
  normalized full name, a shared district, at most 4 years apart and never in the same acta; (3) the rest are
  derived personas; (4) placeholders (`NO INCORPORADO`, `A DESIGNAR`, `PENDIENTE DE INCORPORACION`) keep
  `persona_id` null. Human-confirmed links live in `pipeline/votes/persona_merges_curados.csv`
  (`clave_a`, `clave_b`, `confianza`, `justificacion`; a key is a foto_code, an official `persona_id`, or
  `NOMBRE CLAVE@AR-X` for rows without code). `confianza` = MEDIDO (backed by measured name / district /
  mandate matches) or SUPUESTO (public knowledge, applied but flagged `personas.revision_pendiente`);
  change it to MEDIDO once confirmed, or delete the row to undo the merge.
- **Blocs**: printed name → `bloque_aliases_curados.csv` (truncations, abbreviations and spelling variants,
  each with a measured justification) → case/accent/punctuation equality → new bloc. Nothing else is merged.
  That gives `bloque_id_impreso`; the effective `bloque_id` then prefers the roster (see the table above),
  because the site prints wrong blocs for part of 2011–2015. All analytics use the effective bloc.
- **presentes** = rows − AUSENTE − vacant seats; **quorum** = presentes ≥ 129; the header never counts the
  chair under a vote, and when it prints SIN VOTAR that number includes the chair.
- The stage is idempotent: it removes what a previous run added to `personas` / `bloques` / `bloque_alias` /
  `bloques_review` before re-adding it, so `run core` followed by `stage votes` always gives the same files.
  **After `run core`, run `stage votes` again** (core rewrites `personas` without `origen` and the derived rows).

Known source problems (details and counts in the report): the site prints wrong blocs for part of 2011–2015
(e.g. PRO deputies under "Partido Bloquista de San Juan") — corrected by the effective bloc; the roster names
some blocs in several ways (abbreviations, siglas, names cut at 60 characters) — the pure naming duplicates are
merged in core by `pipeline/core/bloques_equivalentes.csv` (`bloque_id_canonico`, `bloque_id_alias`,
`justificacion`; the alias spellings stay in `bloque_alias` pointing to the canonical bloc; renames and
successor blocs are never merged); 2007–2009 mix both sources because the roster does not cover every deputy yet.

## Stage `fotos` (`pipeline/fotos/`)

Official deputy photos, self-hosted: `votaciones.hcdn.gob.ar/assets/diputados/{foto_code}` answers 403 to
non-browser clients and refuses hotlinking, so they are collected once from a browser and served by the frontend.

1. Collect: `python -m pipeline.fotos.codes` prints the codes of `persona_codigos.csv`; in a browser tab on
   `https://votaciones.hcdn.gob.ar`, paste `pipeline/fotos/collector.js`, run `await collectFotos(codes)` and
   `saveBundle(...)`. Save the file as `forum-data/hcdn_votaciones_fotos.json` (one "Save as", ~56 MB).
2. Build: `python -m pipeline stage fotos` (needs Pillow; skipped if the bundle is missing).

| output | content |
| --- | --- |
| `forum-data/raw/hcdn/fotos/<foto_code>.jpg` + `manifest.json` | byte-exact images, HTTP status, size, sha256 |
| `frontend/fotos/<persona_id>.webp` / `s/<persona_id>.webp` | 192 px / 64 px square crops (WebP q80); override the folder with `FORUM_FOTOS_OUT` |
| `frontend/fotos/index.json` | persona ids with a photo: the UI asks only for files that exist |
| `forum-data/normalized/_fotos_report.md` | codes without image, discarded placeholders, personas with a code but no photo |

Keyed by persona (every API reference carries the id). A persona with several codes gets the photo of the code
printed in its latest vote. Bytes shared by ≥3 codes are the site's generic silhouette and are skipped.
Deterministic: a re-run rewrites nothing and deletes WebPs of personas that no longer have a photo.

## Stage `fichas` (`pipeline/fichas/`)

Occupation, birth date, official e-mail and committees of the deputies in office, from their official profiles
(`www.hcdn.gob.ar/diputados/{slug}/` and `…/comisiones.html`).

1. Collect: in a browser tab on `https://www.hcdn.gob.ar`, paste `pipeline/fichas/collector.js`, run
   `await collectFichas()` (~3 min: one request at a time, 250 ms pauses, 3 attempts) and `saveFichas(...)`. Save the
   file as `forum-data/hcdn_diputados_fichas.json` (~210 KB). The photo URL is left out on purpose: its file name
   carries a number shaped like a CUIL. The site's `robots.txt` (read 2026-12-20) allows general access, declares
   `search=yes, ai-train=no, use=reference` and disallows AI agents by name.
2. Build: `python -m pipeline stage fichas` (pure; after `stage votes`; skipped without the bundle).

| table | key | notes |
| --- | --- | --- |
| `persona_fichas` | `persona_id` | `slug`, `profesion` (as printed), `nacimiento`, `email`, `fecha_snapshot` (Buenos Aires date of the collection). |
| `persona_comisiones` | (`persona_id`, `orden`) | `comision` (as printed), `comision_id` (open-data catalogue, null when the name is not there: joint and special committees), `cargo`. |

- It is a **snapshot**: the site publishes no history, so deputies who left have no row.
- A profile is linked by name + district + date (`IdentityResolver`). No match, several candidates or two profiles
  for one persona → left out and listed in `_fichas_report.md`, never guessed.
- `cargo` is gender-neutral ("Presidencia", "Vicepresidencia 1ª", "Secretaría 2ª", "Vocal") because the site prints most
  posts in masculine; an unknown post is kept as printed and reported. `orden` = rank of the post, then name.

## Stage `redes` (`pipeline/redes/`)

Social media accounts of the deputies in office, from Wikidata (CC0; edited by anyone, not an official source).

```bash
.venv/Scripts/python.exe -m pipeline.redes.collect     # network: forum-data/wikidata_redes.json (several minutes)
.venv/Scripts/python.exe -m pipeline stage redes       # pure; after `stage fichas`; skipped without the bundle
```

The collector waits 5 s between queries and what `Retry-After` says on a 429/5xx. TLS is always verified; if Python
rejects the site because of an expired root in the Windows store, add
`--cafile "C:/Program Files/Git/mingw64/ssl/certs/ca-bundle.crt"`.

| table | key | notes |
| --- | --- | --- |
| `persona_redes` | (`persona_id`, `red`) | `red` = x, instagram, facebook, tiktok, youtube, linkedin; `usuario` (no "@"; in youtube, the channel id or "@handle"), `wikidata_id`, `fecha_snapshot`. |

- Linked when one name contains the other (two words or more, one of them from the surname) and: (1) the birth date is
  the same; or (2) the item is a national deputy without a birth date; or (3) it is a national deputy and the date
  agrees in two of day, month and year. Several candidates under the best rule, or a date that contradicts → not
  linked and listed in `_redes_report.md`, never guessed.
- Deprecated or ended accounts are dropped, a preferred one wins, and two different accounts for one network publish
  none. User names must match a strict pattern per network; the API builds the URL, nothing is read as a link.

## Stage `videos` (`pipeline/videos/`)

Session streams of the official YouTube channel and the second of each vote in them.

```
.venv/Scripts/python.exe -m pipeline.videos.collect     # network: forum-data/hcdn_youtube_sesiones.json
.venv/Scripts/python.exe -m pipeline stage videos       # pure; after `stage votes`; skipped without the bundle
```

1. **Collect** (the only networked step; rerun after new sessions, it reuses what it already has;
   `--refresh` fetches everything again). Lists the "En vivo" tab of youtube.com/@diputados.argentina
   with the requests the web page makes (`youtubei/v1/browse` continuations) and, for every title naming a
   session (`SESIÓN …`, `ASAMBLEA …`), asks `youtubei/v1/player` for the broadcast start
   (`startTimestamp`, UTC) and the archive length. YouTube answers plain HTTP clients, unlike the HCDN sites.
2. **Build**:

| table | key | notes |
| --- | --- | --- |
| `reunion_videos` | `video_id` | `reunion_id` (nullable), `parte` (1, 2… by start), `titulo`, `inicio_utc`, `duracion` (s). |
| `votacion_videos` | `votacion_id` | `video_id`, `segundo`, `origen` = OFICIAL (the acta's `video.inicio` > 1 s points into the session video) or CALCULADO. |

Rules:

- **Second of a vote** = `fecha_hora` (close of the vote, Buenos Aires = UTC−3) − broadcast start − 300 s.
  The archive runs a little behind the wall clock: against the 26 actas that carry the official second
  and fall in a collected stream, the close lands 2–170 s after the official fragment ends (median 88 s;
  one acta whose official fragment spans 7 h is off). The 5 min lead shows the whole vote.
- A vote outside every archive gets no row. Past ~12 h YouTube archives a broadcast in parts; consecutive
  parts overlap a minute or two and the part with more room around the vote wins. `endTimestamp` is the
  end of the broadcast, not of part 1: the archive is `[start, start + duracion]`.
- **Meeting of a video**, first rule that decides: time overlap with `reuniones.inicio`–`fin`; the meeting of
  most of its votes (recent meetings from diary covers have only a date); a part within 15 min of an assigned
  part; the local date when it has one meeting and no other video took it.
- The acta's own `video_url` (stage `votes`) now carries `&t=<inicio>s` when it points into a session video.

Coverage (2026-12-19): 205 session streams from 2015 on, 202 linked to a meeting; 1,096 votes with a second
(361 official, 735 calculated); 2024–2026 above 85 %. Per year in `_videos_report.md`.

## Stage `analytics` (`pipeline/analytics/`)

```
.venv/Scripts/python.exe -m pipeline stage analytics       # needs numpy; reads votaciones + votos
.venv/Scripts/python.exe -m pipeline stage speeches_join   # fills speech/attendance columns when `speeches` ran
```

Placeholder rows are excluded. "Year" = calendar year of the vote; `_periodo` tables use the parliamentary
period. Every formula is also written in `_analytics_report.md`.

| table | key | formulas |
| --- | --- | --- |
| `persona_stats_anual`, `persona_stats_periodo` | (`persona_id`, `anio` / `periodo`) | `votaciones_posibles` = votaciones with a row; `presentismo` = 1 − ausentes / posibles (`sin_votar` = SIN_VOTAR + PRESIDENTE counts as present); `bloque_id` / `distrito_id` = most frequent (effective bloc); `lealtad_bloque` = share of the person's cast votes (A/N/abstention) equal to the bloc's majority position, only where the bloc had ≥ 3 cast votes and a strict (> 50 %) majority (`votos_evaluables`); `rebeldias` = the rest. Annual only, filled by `speeches_join`: `intervenciones`, `palabras` (rol = DIPUTADO, resolved persona), `sesiones_posibles`, `sesiones_presente`, `asistencia_sesiones` (official attendance lists of the diaries). |
| `cohesion_bloque_votacion` | (`votacion_id`, `bloque_id`) | counts, `votantes` = A + N + Abst, `posicion_mayoritaria` (> 50 % of votantes, else null), `rice` = \|A − N\| / (A + N), `acuerdo_3` = (max − ½(votantes − max)) / votantes. |
| `bloque_stats_anual`, `bloque_stats_periodo` | (`bloque_id`, `anio` / `periodo`) | `miembros` (distinct personas in the whole year / period — spans the December turnover), `miembros_max_simultaneos` (largest roll of the bloc in one single votación), `votaciones`, `cohesion_rice_media` = Σ\|A − N\| / Σ(A + N) excluding near-unanimous chamber votes (losing side < 10 % of yes + no; `votaciones_divididas` remain), `cohesion_rice_media_total` (no filter), `acuerdo_3_medio`, `presentismo`, `tasa_exito` = share of `votaciones_con_posicion` where the bloc's A/N majority equals the chamber result. |
| `similitud_personas` | (`anio`, `persona_a` < `persona_b`) | `comparables` = both cast a vote, `coincidencias` = same option, `indice`; pairs with comparables ≥ 10. |
| `similitud_bloques` | (`anio`, `bloque_a` < `bloque_b`) | same on bloc majority positions; blocs with ≥ 2 members; comparables ≥ 10. |
| `persona_coords`, `persona_coords_anual` | (`anio`, `persona_id`); `anio` | First two principal components of the year's vote matrix (A = +1, N = −1, abstention = 0, column-centred, missing imputed with the column mean; people with ≥ 20 cast votes), scaled U·S/√votes. Signs fixed so the largest Peronist bloc of the year (justicialista → FPV-PJ → Frente de Todos → UxP) has x > 0 and the UCR bloc y > 0; anchors and per-axis variance in `persona_coords_anual`. The axes are not ideological labels. |
| `reunion_stats` | (`periodo`, `reunion_no`) | votaciones, min / max / median `presentes`, median `ausentes`, first and last vote, minutes between them. |
| `cobertura_anual` | `anio` | votaciones, real vote rows, personas, blocs, % of rows with official / derived / no identity, `intervenciones` (deputy interventions of the year, after `speeches_join`). |
| `gobiernos` | (`gobierno_id`, `bloque_id`) | Copy of `pipeline/analytics/gobiernos.csv` (curated, one justified row per bloc of the President's party, consecutive dates, `hasta` empty = in office). A change of government, or a new name of the ruling bloc, is a new row; the stage stops if a bloc does not exist. |
| `votacion_dinamica` | `votacion_id` | Votaciones since 2007-12-10. `tipo` ∈ SIN_DATOS, CONSENSO, TRANSVERSAL, GOBIERNO_VS_OPOSICION, GOBIERNO_Y_OPOSICION, SIN_ALINEAMIENTO (first rule that holds; consensus is measured against the option that won, not the most voted one); `linea_gobierno` = A/N majority of the ruling bloc (≥ 3 cast votes); `oposicion_bloque_id` / `posicion_oposicion` = largest other bloc; `terceros_con_gobierno` / `terceros_contra_gobierno` = A/N votes of the rest; `disidencia`; `votos_para_cambiar` = fewest winning votes that, switching sides, turn the result (null before 2011 or without the majority required; 0 of 1,751 results contradicted); `ausencias_alcanzaban`. A bloc is decisive when it gave the winning side ≥ `votos_para_cambiar`: not stored per votación, it is a comparison with `cohesion_bloque_votacion`. |
| `bloque_apoyo_anual` | (`bloque_id`, `anio`, `gobierno_id`, `alcance`) | Disputed votaciones only (neither CONSENSO nor SIN_DATOS). `alcance` = FONDO (`fase` GENERAL or OTRA) or TODAS. Seats `con`, `contra`, `abstenciones`, `ausentes` over `votaciones` (those with a government line); `decisivas` of `evaluables`. |

The rules of the last three are in `pipeline/analytics/dinamica.py`, with the reasons in `docs/propuestas/dinamica-politica.md`.

Nothing is filtered by sample size beyond the `comparables` ≥ 10 of the similarity tables: `votaciones_posibles`,
`votaciones_divididas` and `comparables` are published so the API applies `minVotaciones` / `minComparables`
(default 30) at query time.

`python -m pipeline stage caveats` writes `forum-data/normalized/_data_caveats.md` (Spanish): every known
limitation the public Metodología page must disclose, with the numbers measured on the current tables.

Layout additions: `core/fusiones.py` + `core/persona_ids_fusionados.csv`, `core/bloques_equivalentes.csv`, `votes/` (unpack, parse, identidad,
bloques, run, report + five curated CSVs), `analytics/` (formulas, dinamica + `gobiernos.csv`, run, report, join_speeches, caveats), `tests/test_votes_*.py`, `tests/test_analytics_*.py`, `tests/test_dinamica_units.py`.

## Updating production: `pipeline/sqlite_build/delta.py`

```
.venv/Scripts/python.exe -m pipeline.sqlite_build.delta OLD_DIR NEW_DIR OUT_DIR --check
```

Writes `OUT_DIR/forum.delta.sql` and `OUT_DIR/forum_text.delta.sql`, the SQL that turns production (Cloudflare D1)
into a new build without loading it again. Both input folders hold `forum.db` and `forum_text.db` and are only read.

1. `OLD_DIR`: a local copy of production. If the schema changed, apply the pending `api/migrations/*.sql` to that copy
   first; otherwise the command stops and names what is missing.
2. `NEW_DIR`: the output of `python -m pipeline.sqlite_build`.
3. Run with `--check`: it applies the files to a temporary copy of `OLD_DIR` (about 400 MB in the system temp folder) and
   compares every table with `NEW_DIR`, the foreign keys, every search index with its content, and searches each added row.
4. Migrate production, then `wrangler d1 execute <db> --remote --file <x>.delta.sql` for each database.

Exit code: 0 ok, 1 the check failed (do not apply the files), 2 the delta cannot be generated.

- Search indexes (FTS5 with external content, on a table or a view) are found in the schema and maintained by the delta.
- `rid` is load order: existing rows keep the one of production and new rows go after the last, so it may differ from
  `NEW_DIR`. A table is treated this way when it has an `INTEGER PRIMARY KEY` that no foreign key references and a
  `NOT NULL UNIQUE` key.
- The rows written are an estimate (table + indexes + search index); it warns over 100,000, the daily limit of D1's free
  plan, and when a statement is over 100 KB.
- Not supported, stops with a message: triggers, FTS tables without external content, UNIQUE indexes on expressions, and
  texts over 20,000 characters in a table without a primary key.
