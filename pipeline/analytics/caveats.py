"""`_data_caveats.md`: every known limitation of the data, measured on the tables of this run.

Written in Spanish because it feeds the public "Metodología" page. Each number is read
from the normalized tables (nothing is hard-coded); sections whose inputs are missing
say so instead of being dropped.
"""
from __future__ import annotations

import csv
from collections import Counter, defaultdict
from pathlib import Path
from typing import Sequence

from pipeline import paths
from pipeline.analytics import formulas as f
from pipeline.csvio import read_csv

csv.field_size_limit(2**31 - 1)
NAME = "_data_caveats.md"
DEFAULT_MINIMUM = 30                # default of the API's minVotaciones / minComparables


def _pct(part: float, total: float) -> str:
    return f"{100 * part / total:.1f} %" if total else "—"


def _table(header: Sequence[str], rows: Sequence[Sequence[object]]) -> list[str]:
    lines = ["| " + " | ".join(header) + " |", "|" + "|".join(" --- " for _ in header) + "|"]
    return lines + ["| " + " | ".join(str(cell) for cell in row) + " |" for row in rows] + [""]


def _vote_rows(directory: Path, year_of: dict[str, str]) -> tuple[dict[str, Counter], Counter]:
    """Per year: bloc source and remapped rows of the real rows; plus placeholder rows by printed name."""
    per_year: dict[str, Counter] = defaultdict(Counter)
    placeholders: Counter = Counter()
    with (directory / "votos.csv").open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            if row["es_placeholder"] == "true":
                placeholders[row["nombre_impreso"] or "(nombre vacío)"] += 1
                continue
            stat = per_year[year_of[row["votacion_id"]]]
            stat["filas"] += 1
            stat[row["bloque_fuente"] or "SIN_BLOQUE"] += 1
            stat["impreso_pese_al_padron"] += row["bloque_fuente"] in ("IMPRESO_ADELANTADO", "IMPRESO_CURADO")
            stat["reasignadas"] += bool(row["bloque_id_impreso"]) and row["bloque_fuente"] == "PADRON" \
                and row["bloque_id_impreso"] != row["bloque_id"]
    return per_year, placeholders


def _speech_rows(directory: Path) -> tuple[dict[str, Counter], Counter]:
    """Per year of chamber sittings: turns, turns with a topic, deputy turns and resolved ones; diaries by kind."""
    kind = {row["fuente_pdf"]: row["tipo"] for row in read_csv(directory / "diarios.csv")}
    per_year: dict[str, Counter] = defaultdict(Counter)
    with (directory / "intervenciones.csv").open(encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle)
        header = next(reader)
        at = {name: header.index(name) for name in ("fuente_pdf", "fecha", "rol", "persona_id", "tema_id")}
        for row in reader:
            if kind.get(row[at["fuente_pdf"]]) == "asamblea":
                continue
            stat = per_year[row[at["fecha"]][:4]]
            stat["turnos"] += 1
            stat["con_tema"] += bool(row[at["tema_id"]])
            if row[at["rol"]] == "DIPUTADO":
                stat["diputado"] += 1
                stat["diputado_resuelto"] += bool(row[at["persona_id"]])
    return per_year, Counter(kind.values())


def fichas_section(directory: Path) -> list[str]:
    """Official profiles: snapshot date and how many of the deputies in office have each datum."""
    out = ["## 10. Ficha oficial: profesión, contacto y comisiones", ""]
    if not all((directory / f"{name}.csv").exists() for name in ("persona_fichas", "persona_comisiones")):
        return out + ["Las fichas oficiales no están generadas (`python -m pipeline stage fichas`).", ""]
    fichas = read_csv(directory / "persona_fichas.csv")
    if not fichas:
        return out + ["Ninguna ficha oficial quedó vinculada a una persona.", ""]
    snapshot = max(row["fecha_snapshot"] for row in fichas)
    en_ejercicio = {m["persona_id"] for m in read_csv(directory / "mandatos.csv") if m["desde"] <= snapshot <= m["hasta"]}
    con_comisiones = {row["persona_id"] for row in read_csv(directory / "persona_comisiones.csv")}
    con = {campo: sum(1 for row in fichas if row[campo]) for campo in ("profesion", "nacimiento", "email")}
    return out + [
        f"- Salen de la ficha de cada diputado en hcdn.gob.ar, tal como estaba el **{snapshot}**: es una foto de ese día, sin "
        f"historial. La tienen **{len(fichas)}** de los {len(en_ejercicio)} diputados en ejercicio en esa fecha; quienes dejaron la "
        "banca antes no tienen estos datos, y los cambios posteriores no aparecen hasta la próxima recolección.",
        f"- Con profesión: {con['profesion']}; con fecha de nacimiento: {con['nacimiento']}; con correo oficial: {con['email']}; "
        f"con comisiones: {len(con_comisiones)}. La Cámara indica que esa información la suministra y actualiza cada despacho: "
        "un dato que falta es un dato que la ficha no trae.",
        "- Los cargos en las comisiones se muestran en forma neutra (\"Presidencia\", \"Secretaría 2ª\") porque la fuente imprime "
        "casi todos en masculino.", ""]


def redes_section(directory: Path) -> list[str]:
    """Accounts from Wikidata: date, coverage and what an absence means."""
    out = ["## 11. Redes sociales (Wikidata)", ""]
    if not all((directory / f"{name}.csv").exists() for name in ("persona_fichas", "persona_redes")):
        return out + ["Las redes sociales no están generadas (`python -m pipeline stage redes`).", ""]
    redes = read_csv(directory / "persona_redes.csv")
    if not redes:
        return out + ["Ninguna cuenta quedó vinculada a un diputado en ejercicio.", ""]
    total = len(read_csv(directory / "persona_fichas.csv"))
    nombres = {"x": "X", "instagram": "Instagram", "facebook": "Facebook", "tiktok": "TikTok", "youtube": "YouTube", "linkedin": "LinkedIn"}
    por_red = Counter(row["red"] for row in redes)
    return out + [
        f"- Salen de Wikidata (wikidata.org, datos CC0), consultada el **{max(row['fecha_snapshot'] for row in redes)}**. La puede editar "
        "cualquier persona: **no es una fuente oficial** y ni la Cámara ni este sitio verificaron que las cuentas sean de los diputados "
        "ni que sigan activas. La ficha oficial no informa redes.",
        f"- Tienen al menos una cuenta **{len({row['persona_id'] for row in redes})}** de los {total} diputados en ejercicio con ficha oficial "
        f"({', '.join(f'{nombre}: {por_red[red]}' for red, nombre in nombres.items())}). Que falte no significa que la persona no "
        "tenga cuenta: solo que Wikidata no la registra o que no se pudo confirmar.",
        "- Una persona se vincula por nombre y fecha de nacimiento, o por nombre y cargo de diputado nacional; ante la duda no se "
        "vincula. Si Wikidata da varias cuentas para la misma red, no se muestra ninguna.", ""]


def render(directory: Path = paths.NORMALIZED_DIR) -> str:
    """The whole document as Markdown."""
    votaciones = read_csv(directory / "votaciones.csv")
    year_of = {row["votacion_id"]: row["anio"] for row in votaciones}
    per_year, placeholders = _vote_rows(directory, year_of)
    cobertura = read_csv(directory / "cobertura_anual.csv")
    personas = read_csv(directory / "personas.csv")
    issues = Counter(row["regla"] for row in read_csv(directory / "_votes_issues.csv"))
    derived = sum(1 for p in personas if p.get("origen") == "DERIVADA")
    pending = sum(1 for p in personas if p.get("revision_pendiente") == "true")
    alias = read_csv(directory / "persona_id_alias.csv") if (directory / "persona_id_alias.csv").exists() else []
    bloques = read_csv(directory / "bloques.csv")
    junk = [b["nombre"] for b in bloques if b.get("es_basura") == "true"]
    families = sorted({b["familia"] for b in bloques if b.get("familia")})
    total = Counter()
    for stat in per_year.values():
        total.update(stat)

    out = ["# Limitaciones conocidas de los datos", "",
           "Lista de lo que la página de Metodología debe informar. Todos los números se midieron sobre las tablas de "
           "`forum-data/normalized/` en esta corrida del pipeline (`python -m pipeline stage caveats` la regenera); el detalle "
           "está en `_votes_report.md`, `_analytics_report.md` y `_speeches_report.md`.", ""]

    out += ["## 1. Identidad de los diputados antes de 2010", "",
            "El padrón oficial de diputados (datos abiertos de la HCDN) solo es completo desde el 10-12-2009. Las actas de votación "
            "empiezan en 1993. Cuando una fila de una votación no corresponde a nadie del padrón se crea una **persona derivada** "
            f"(id `DER-…`, sin género ni mandatos oficiales) a partir del nombre, el distrito y el código de foto que imprime el sitio "
            f"de votaciones: hay **{derived}** personas derivadas sobre {len(personas)}. Sus períodos en la Cámara "
            "(`mandatos_derivados`) son aproximados: van de la primera a la última acta en que figuran.", "",
            "Porcentaje de las filas de votación (sin bancas vacantes) de cada año según el origen de la identidad:", ""]
    out += _table(["año", "votaciones", "identidad oficial", "identidad derivada", "sin identidad"],
                  [[r["anio"], r["votaciones"], f"{r['pct_identidad_oficial']} %", f"{r['pct_identidad_derivada']} %",
                    f"{r['pct_sin_identidad']} %"] for r in cobertura if float(r["pct_identidad_derivada"] or 0) > 0])
    out += ["Desde 2010 la identidad derivada es 0 % todos los años.", "",
            "- Dos tramos del mismo nombre se unen automáticamente solo con nombre completo idéntico, un distrito en común, "
            "no más de 4 años entre ambos y sin coincidir nunca en una misma acta. Homónimos reales pueden quedar unidos y una misma "
            "persona puede quedar partida en dos; los casos dudosos están en `personas_review.csv`.",
            f"- **{pending}** perfiles se armaron con una unión manual basada en conocimiento público todavía no verificado contra una "
            "fuente (`personas.revision_pendiente = true`); deben mostrarse con una marca de \"en revisión\".",
            f"- El padrón traía **{len(alias)}** diputados con dos ids (vuelven a la Cámara años después con un id nuevo); se fusionaron "
            "en el id más antiguo y `persona_id_alias` conserva el id retirado.", ""]

    out += ["## 2. Bloque de cada voto", "",
            "El sitio de votaciones imprime un bloque en cada fila, pero para parte de 2011–2015 ese dato es erróneo (por ejemplo, "
            "diputados del PRO figuran como \"Partido Bloquista de San Juan\"). Regla aplicada (`votos.bloque_id`, con el origen en "
            "`votos.bloque_fuente`): se usa el **bloque del padrón oficial** vigente el día de la votación cuando la persona es "
            "oficial y tiene exactamente una membresía ese día (`PADRON`); en cualquier otro caso, el **bloque impreso** en el acta "
            "(`IMPRESO`). Dos excepciones conservan el bloque impreso aunque el padrón tenga otro: cuando el impreso es el "
            "*siguiente* bloque de la persona en el padrón y esa membresía empieza dentro de los 30 días posteriores "
            f"(`IMPRESO_ADELANTADO`: el padrón registra el cambio con demora; {total['IMPRESO_ADELANTADO']} filas) y los casos "
            f"puntuales de `bloque_overrides_curados.csv` (`IMPRESO_CURADO`; {total['IMPRESO_CURADO']} filas, pendientes de "
            "confirmación). El bloque impreso se conserva siempre en `votos.bloque_id_impreso`.", ""]
    out += _table(["año", "filas", "bloque del padrón", "bloque impreso", "padrón distinto del impreso"],
                  [[year, s["filas"], _pct(s["PADRON"], s["filas"]), _pct(s["IMPRESO"] + s["impreso_pese_al_padron"], s["filas"]),
                    _pct(s["reasignadas"], s["PADRON"])]
                   for year, s in sorted(per_year.items())])
    out += ["- `padrón distinto del impreso` = filas con bloque del padrón cuyo bloque impreso era otro: incluye las correcciones "
            "de 2011–2015, pero también bloques que el padrón y el sitio nombran distinto y cambios de bloque fechados con días de diferencia.",
            "- Hasta 2006 todos los bloques son los impresos; 2007–2009 mezclan ambas fuentes (el padrón no cubre a todos los "
            "diputados), de modo que un mismo bloque puede aparecer con dos nombres en esos años.",
            "- Las fuentes escriben algunos bloques de más de una forma. Se unifican mayúsculas, acentos y puntuación, y además dos "
            "listas cortas y justificadas de duplicados de nombre: abreviaturas, siglas y nombres cortados a 60 caracteres del padrón "
            "(`pipeline/core/bloques_equivalentes.csv`) y grafías del sitio de votaciones (`bloque_aliases_curados.csv`). Los cambios "
            "de denominación y los bloques sucesores **no** se unen: son bloques distintos (los parecidos están en `bloques_review.csv`).",
            f"- `bloques.familia` agrupa, solo para la presentación (por ejemplo un color estable), bloques que son continuación uno "
            f"de otro: {'; '.join(families)}. Las estadísticas se calculan siempre por bloque, nunca por familia.",
            "- Cuando el sitio imprime el bloque *anterior* de la persona el día en que el padrón fecha el cambio, se muestra el del padrón.",
            f"- Valores impresos que no son bloques se conservan marcados `bloques.es_basura` y no deben mostrarse: {', '.join(junk) or 'ninguno'}.", ""]

    signos = sum(1 for v in votaciones if v["tipo"] != "NOMINAL")
    out += ["## 3. Totales del acta y filas", "",
            f"- De {len(votaciones)} votaciones, {len(votaciones) - signos} son nominales (una fila por banca) y **{signos}** son por signos: "
            "tienen resultado pero no el voto de cada diputado, y no entran en ninguna estadística individual.",
            f"- En **{issues['totales_no_reconcilian']}** actas nominales los totales impresos en la cabecera no coinciden con la suma de "
            "las filas; se publican los totales de la cabecera y las filas tal como están, y el caso queda en `_votes_issues.csv`.",
            "- La cabecera nunca cuenta al presidente de la sesión bajo un voto: figura como \"sin votar\". `presentes` = filas − "
            "ausentes − bancas vacantes; se asume que \"sin votar\" significa presente sin emitir voto.",
            f"- {issues['voto_fuera_de_mandato']} votos de 2010 en adelante figuran fuera del mandato oficial de la persona "
            "(errores de la fuente) y se conservan.", ""]

    out += ["## 4. Bancas vacantes", "",
            f"**{sum(placeholders.values())}** filas no corresponden a una persona sino a una banca sin ocupar "
            f"({'; '.join(f'«{name}» {n}' for name, n in placeholders.most_common())}). No tienen `persona_id`, no cuentan como "
            "presentes ni entran en las estadísticas"
            + (f"; {issues['placeholder_con_voto']} de ellas figura con un voto emitido en la fuente." if issues["placeholder_con_voto"] else "."), ""]

    recent = max(v["anio"] for v in votaciones)
    unlinked = Counter(v["anio"] for v in votaciones if not v["reunion_id"])
    first_linked = min((v["anio"] for v in votaciones if v["reunion_id"]), default="—")
    out += ["## 5. Vínculo entre votaciones y sesiones", "",
            f"- El listado oficial de sesiones (`reuniones`) empieza en el período 126: las votaciones anteriores a {first_linked} no "
            "tienen sesión asociada.",
            f"- **{unlinked[recent]}** votaciones de {recent} pertenecen a sesiones que el listado oficial todavía no publica "
            f"(de {sum(1 for v in votaciones if v['anio'] == recent)} del año); se muestran sin sesión.",
            "- Las fechas de `reuniones` de los datos abiertos están corridas 2 días respecto de los diarios de sesiones y de los "
            "horarios de las votaciones; se corrigen sumando 2 días (verificado contra las votaciones de todos los períodos, "
            f"incluidos los posteriores al último diario disponible). {issues['reunion_fuera_de_ventana']} votación queda fuera de la "
            "ventana de su sesión y se deja sin vincular.", ""]

    out += ["## 6. Discursos (diarios de sesiones)", ""]
    if (directory / "intervenciones.csv").exists() and (directory / "diarios.csv").exists():
        speech, kinds = _speech_rows(directory)
        whole = Counter()
        for stat in speech.values():
            whole.update(stat)
        years = sorted(speech)
        out += [f"- Hay diarios de sesiones de {years[0]} a {years[-1]} ({sum(kinds.values())} diarios, {kinds['asamblea']} de ellos de "
                "asambleas legislativas); antes de esa fecha no hay discursos. El texto se extrae de PDF: puede tener errores de "
                "lectura.",
                f"- El orador se identifica por el apellido impreso (\"Sr. Pérez\"): {_pct(whole['diputado_resuelto'], whole['diputado'])} "
                "de las intervenciones de diputados quedan asignadas a una persona; el resto (apellidos ambiguos o mal escritos) "
                "no se asigna a nadie. Las estadísticas por persona cuentan solo intervenciones como diputado, no las hechas "
                "presidiendo la sesión.",
                f"- **Tema de cada intervención**: se toma del sumario del diario; {_pct(whole['con_tema'], whole['turnos'])} de las "
                "intervenciones tienen tema. La cobertura es baja en algunos años:", ""]
        out += _table(["año", "intervenciones", "con tema", "diputados con persona asignada"],
                      [[year, speech[year]["turnos"], _pct(speech[year]["con_tema"], speech[year]["turnos"]),
                        _pct(speech[year]["diputado_resuelto"], speech[year]["diputado"])] for year in years])
        out += ["- En las asambleas legislativas hablan sobre todo el Presidente de la Nación y senadores, que no están en el "
                "padrón de diputados.", ""]
    else:
        out += ["Las tablas de discursos no están generadas (`python -m pipeline stage speeches`).", ""]

    out += ["## 7. Presentismo: dos fuentes distintas", "",
            "- `presentismo` (por votaciones) = 1 − ausencias / votaciones nominales en las que la persona tenía banca. Mide la "
            "presencia en el momento de cada votación, desde 1993.",
            "- `asistencia_sesiones` = sesiones con estado PRESENTE / sesiones en cuya lista oficial de asistencia (impresa en el "
            "diario de sesiones) figura la persona. Existe solo para los años con diarios, y las licencias y ausencias con aviso "
            "cuentan como no presente.",
            "- Las dos cifras no tienen por qué coincidir: se puede estar presente en la sesión y ausente en una votación.", ""]

    out += ["## 8. Definiciones (una línea cada una)", "",
            "- **Votos emitidos**: afirmativo, negativo o abstención. Ausente, presidente y \"sin votar\" no son votos emitidos.",
            f"- **Posición del bloque** en una votación: la opción con más del 50 % de los votos emitidos del bloque; sin mayoría estricta no hay posición.",
            f"- **Lealtad al bloque**: porcentaje de los votos emitidos de la persona iguales a la posición de su bloque, contando solo "
            f"votaciones en que el bloque tuvo al menos {f.MIN_BLOC_VOTERS} votos emitidos (los bloques de 1 o 2 personas no tienen lealtad).",
            "- **Cohesión (Rice)**: |afirmativos − negativos| / (afirmativos + negativos) del bloque; el promedio anual pondera por votos y "
            f"excluye las votaciones casi unánimes de la Cámara (lado perdedor por debajo del {f.NEAR_UNANIMOUS:.0%}).",
            "- **Acuerdo de tres opciones**: (máx(A, N, Abst) − ½ · resto) / votos emitidos; 1 = unánime, 0 = tres tercios.",
            "- **Tasa de éxito**: porcentaje de votaciones en que la posición del bloque (afirmativa o negativa) coincidió con el resultado.",
            f"- **Similitud entre dos personas**: coincidencias / votaciones en que ambas emitieron voto, por año; solo pares con al menos {f.MIN_COMPARABLES} votaciones comparables.",
            "- **Similitud entre dos bloques**: lo mismo sobre la posición de cada bloque.",
            f"- **Mapa de posiciones**: dos primeras componentes principales de la matriz de votos del año (A = +1, N = −1, abstención = 0), "
            f"para personas con al menos {f.MIN_CAST_FOR_COORDS} votos emitidos. Los ejes son estadísticos, no ideológicos, y no son comparables entre años.",
            "- **Miembros de un bloque en un año**: personas distintas que figuraron en el bloque durante el año calendario; como el "
            "recambio es en diciembre puede superar el tamaño real, que se informa aparte (`miembros_max_simultaneos`).", ""]

    out += ["## 9. Muestras chicas", "",
            f"Las tablas publican todos los valores junto con su tamaño de muestra (`votaciones_posibles`, `votaciones_divididas`, "
            f"`comparables`). La API aplica un mínimo por defecto de {DEFAULT_MINIMUM} (`minVotaciones` / `minComparables`): por debajo "
            "de eso un porcentaje no es informativo (por ejemplo, diputados que asumieron en diciembre, o bloques creados a fin de año).", ""]

    out += fichas_section(directory)
    out += redes_section(directory)
    return "\n".join(out)


def write_caveats(source_dir: Path = paths.NORMALIZED_DIR, out_dir: Path | None = None) -> Path | None:
    """Write `_data_caveats.md`; None when the votes or analytics tables are missing."""
    needed = ("votaciones.csv", "votos.csv", "cobertura_anual.csv", "personas.csv", "bloques.csv", "_votes_issues.csv")
    if not all((source_dir / name).exists() for name in needed):
        return None
    path = (out_dir or source_dir) / NAME
    path.write_text(render(source_dir), encoding="utf-8", newline="\n")
    return path
