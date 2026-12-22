"""Political dynamics of each votación: kind of conflict, votes that decided it, support for the government.

Pure functions over the acta (`votaciones`) and the tallies per bloc (`cohesion_bloque_votacion`). The rules, with
the reasons and worked examples, are in docs/propuestas/dinamica-politica.md; decisions A–D were approved on 2026-12-22.

* Government line: strict majority position (A or N) of the bloc of the President's party (`gobiernos.csv`).
* Main opposition: the largest other bloc in that votación. Third parties ("terceros"): all the rest.
* A bloc is decisive when it gave the winning side at least `votos_para_cambiar` votes.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from fractions import Fraction
from pathlib import Path
from typing import Any, Iterable, Mapping, Sequence

from pipeline.csvio import read_csv

GOBIERNOS_PATH = Path(__file__).with_name("gobiernos.csv")

UMBRAL_CONSENSO = Fraction(10, 100)       # below this share of cast votes away from the winning option: CONSENSO
UMBRAL_TRANSVERSAL = Fraction(15, 100)    # from this share of cast votes against their own bloc: TRANSVERSAL
MIN_VOTANTES_LINEA = 3                    # cast votes the ruling bloc needs to have a line
MIN_VOTANTES_DISIDENCIA = 2               # cast votes a bloc needs for its dissenters to count (as api/src/lib/disidencia.ts)
DECISIVOS_DESDE = "2011-01-01"            # before, the actas almost never print the majority required
MIEMBROS_DEL_CUERPO = 257
FASES_DE_FONDO = frozenset({"GENERAL", "OTRA"})   # OTRA holds decrees and insistences against vetoes

A, N, ABST = "AFIRMATIVO", "NEGATIVO", "ABSTENCION"
TIPOS = ("SIN_DATOS", "CONSENSO", "TRANSVERSAL", "GOBIERNO_VS_OPOSICION", "GOBIERNO_Y_OPOSICION", "SIN_ALINEAMIENTO")
NO_DISPUTADAS = frozenset({"SIN_DATOS", "CONSENSO"})
FONDO, TODAS = "FONDO", "TODAS"


@dataclass(frozen=True)
class Gobierno:
    """One bloc that speaks for the President's party between two dates (`hasta` '' = still in office)."""

    gobierno_id: str
    presidencia: str
    desde: str
    hasta: str
    bloque_id: str


@dataclass(frozen=True)
class Bloque:
    """Tally of one bloc in one votación."""

    bloque_id: str
    afirmativos: int = 0
    negativos: int = 0
    abstenciones: int = 0
    ausentes: int = 0
    sin_votar: int = 0
    posicion: str | None = None           # strict majority of the cast votes

    @property
    def votantes(self) -> int:
        return self.afirmativos + self.negativos + self.abstenciones

    @property
    def bancas(self) -> int:
        return self.votantes + self.ausentes + self.sin_votar

    @property
    def disidentes(self) -> int:
        """Cast votes other than the bloc's position; 0 when there is no position to depart from."""
        if self.posicion is None or self.votantes < MIN_VOTANTES_DISIDENCIA:
            return 0
        return self.votantes - self.votos(self.posicion)

    def votos(self, opcion: str) -> int:
        return {A: self.afirmativos, N: self.negativos, ABST: self.abstenciones}[opcion]


@dataclass(frozen=True)
class Acta:
    """What the rules need from a row of `votaciones`."""

    fecha: str
    resultado: str | None
    afirmativos: int
    negativos: int
    abstenciones: int
    ausentes: int
    presentes: int
    tipo_mayoria: str | None = None
    base_mayoria: str | None = None

    @classmethod
    def from_row(cls, row: Mapping[str, str]) -> "Acta":
        number = lambda name: int(row[name] or 0)
        return cls(row["fecha_hora"][:10], row["resultado"] or None, number("afirmativos"), number("negativos"),
                   number("abstenciones"), number("ausentes"), number("presentes"),
                   row["tipo_mayoria"] or None, row["base_mayoria"] or None)


# --- who governs --------------------------------------------------------------------------------------

def load_gobiernos(path: Path = GOBIERNOS_PATH) -> list[Gobierno]:
    """The curated table, in date order: every row justified, consecutive periods, only the last one open."""
    rows = read_csv(path)
    if not rows or not all(row["justificacion"].strip() for row in rows):
        raise ValueError(f"{path.name}: empty table or row without justificacion")
    gobiernos = [Gobierno(**{name: row[name].strip() for name in Gobierno.__dataclass_fields__}) for row in rows]
    for g in gobiernos:
        if not (g.gobierno_id and g.presidencia and g.bloque_id) or (g.hasta and g.hasta < g.desde):
            raise ValueError(f"{path.name}: incomplete row or inverted dates: {g}")
        date.fromisoformat(g.desde)
    for previous, following in zip(gobiernos, gobiernos[1:]):
        if not previous.hasta or date.fromisoformat(previous.hasta) + timedelta(days=1) != date.fromisoformat(following.desde):
            raise ValueError(f"{path.name}: gap or overlap between {previous.bloque_id} and {following.bloque_id}")
    return gobiernos


def gobierno_en(gobiernos: Iterable[Gobierno], fecha: str) -> Gobierno | None:
    return next((g for g in gobiernos if g.desde <= fecha and (not g.hasta or fecha <= g.hasta)), None)


def linea_del_gobierno(bloques: Iterable[Bloque], bloque_id: str) -> str | None:
    """A or N; None when the ruling bloc is missing, has too few votes, is tied or mostly abstained."""
    oficial = next((b for b in bloques if b.bloque_id == bloque_id), None)
    if oficial is None or oficial.votantes < MIN_VOTANTES_LINEA or oficial.posicion not in (A, N):
        return None
    return oficial.posicion


def principal_oposicion(bloques: Iterable[Bloque], bloque_id: str) -> Bloque | None:
    """The bloc with most seats in the votación other than the ruling one; ties → smallest id."""
    otros = [b for b in bloques if b.bloque_id != bloque_id]
    return min(otros, key=lambda b: (-b.bancas, b.bloque_id)) if otros else None


# --- the result ---------------------------------------------------------------------------------------

def aprueba(acta: Acta, afirmativos: int, negativos: int, presentes: int) -> bool:
    """Whether those votes pass under the majority the acta requires (which must be known).

    "Más de la mitad" and "La mitad más uno" need more than half; two thirds and three quarters admit equality.
    Abstentions are not votos emitidos; with the other bases abstaining equals not supporting.
    """
    total = {"Votos Emitidos": afirmativos + negativos, "Legisladores Presentes": presentes,
             "Miembros del Cuerpo": MIEMBROS_DEL_CUERPO}[acta.base_mayoria or ""]
    if acta.tipo_mayoria in ("Más de la mitad", "La mitad más uno"):
        return 2 * afirmativos > total
    share = {"Dos tercios": Fraction(2, 3), "Tres cuartos": Fraction(3, 4)}[acta.tipo_mayoria or ""]
    return afirmativos >= share * total


def _calculable(acta: Acta) -> bool:
    return (acta.fecha >= DECISIVOS_DESDE and acta.tipo_mayoria is not None and acta.base_mayoria is not None
            and acta.resultado in (A, N) and acta.afirmativos + acta.negativos > 0)


def votos_para_cambiar(acta: Acta) -> int | None:
    """Fewest votes of the winning side that, moved to the other one, turn the result; None when it cannot be known."""
    if not _calculable(acta):
        return None
    gano = acta.resultado == A
    ganadores = acta.afirmativos if gano else acta.negativos
    for k in range(1, ganadores + 1):
        paso = -k if gano else k
        if aprueba(acta, acta.afirmativos + paso, acta.negativos - paso, acta.presentes) != gano:
            return k
    return None


def ausencias_alcanzaban(acta: Acta) -> bool | None:
    """Would the result change if every absentee had voted with the losing side?"""
    if not _calculable(acta):
        return None
    gano, faltaron = acta.resultado == A, acta.ausentes
    si, no = (0, faltaron) if gano else (faltaron, 0)
    return aprueba(acta, acta.afirmativos + si, acta.negativos + no, acta.presentes + faltaron) != gano


# --- kind of votación ---------------------------------------------------------------------------------

def clasificar(acta: Acta, bloques: Sequence[Bloque], linea: str | None, oposicion: Bloque | None) -> tuple[str, float | None]:
    """`(tipo, disidencia)`: the first rule that holds, and the share of cast votes against their own bloc."""
    if not bloques or acta.afirmativos + acta.negativos == 0:
        return "SIN_DATOS", None
    emitidos = acta.afirmativos + acta.negativos + acta.abstenciones
    disidencia = Fraction(sum(b.disidentes for b in bloques), emitidos)
    # The option that won, not the most voted one: 126 to 7 is a defeat when 129 were needed. A tie or an acta
    # without result has no winner, so nobody can be said to have gone along with it.
    ganadores = {A: acta.afirmativos, N: acta.negativos}.get(acta.resultado or "", 0)
    if emitidos - ganadores < UMBRAL_CONSENSO * emitidos:
        tipo = "CONSENSO"
    elif disidencia >= UMBRAL_TRANSVERSAL:
        tipo = "TRANSVERSAL"
    elif linea is None or oposicion is None or oposicion.posicion not in (A, N):
        tipo = "SIN_ALINEAMIENTO"
    else:
        tipo = "GOBIERNO_Y_OPOSICION" if oposicion.posicion == linea else "GOBIERNO_VS_OPOSICION"
    return tipo, float(disidencia)


# --- tables -------------------------------------------------------------------------------------------

DINAMICA_COLUMNS = ("votacion_id", "fecha", "tipo", "gobierno_id", "linea_gobierno", "oposicion_bloque_id", "posicion_oposicion",
                    "terceros_con_gobierno", "terceros_contra_gobierno", "disidencia", "votos_para_cambiar", "ausencias_alcanzaban")
APOYO_COUNTS = ("votaciones", "con", "contra", "abstenciones", "ausentes", "evaluables", "decisivas")
APOYO_COLUMNS = ("bloque_id", "anio", "gobierno_id", "alcance", *APOYO_COUNTS)


def bloques_por_votacion(cohesion: Mapping[str, Sequence[Any]]) -> dict[int, list[Bloque]]:
    """The columns of `cohesion_bloque_votacion` as `{votacion_id: [Bloque, …]}`."""
    names = ("votacion_id", "bloque_id", "afirmativos", "negativos", "abstenciones", "ausentes", "sin_votar", "posicion_mayoritaria")
    out: dict[int, list[Bloque]] = defaultdict(list)
    for votacion_id, bloque_id, *counts, posicion in zip(*(cohesion[name] for name in names)):
        out[int(votacion_id)].append(Bloque(bloque_id, *map(int, counts), posicion or None))
    return out


def tablas(votaciones: Sequence[Mapping[str, str]], cohesion: Mapping[str, Sequence[Any]],
           gobiernos: Sequence[Gobierno]) -> dict[str, dict[str, list[Any]]]:
    """`gobiernos`, `votacion_dinamica` (one row per votación since the first government) and `bloque_apoyo_anual`."""
    por_votacion = bloques_por_votacion(cohesion)
    filas: list[tuple[Any, ...]] = []
    apoyo: dict[tuple[str, int, str, str], dict[str, int]] = defaultdict(lambda: dict.fromkeys(APOYO_COUNTS, 0))
    for row in votaciones:
        acta = Acta.from_row(row)
        gobierno = gobierno_en(gobiernos, acta.fecha)
        if gobierno is None:
            continue
        votacion_id = int(row["votacion_id"])
        bloques = por_votacion.get(votacion_id, [])
        linea = linea_del_gobierno(bloques, gobierno.bloque_id)
        oposicion = principal_oposicion(bloques, gobierno.bloque_id)
        tipo, disidencia = clasificar(acta, bloques, linea, oposicion)
        k = votos_para_cambiar(acta)
        con = contra = None
        if linea is not None:
            contraria = N if linea == A else A
            terceros = [b for b in bloques if b.bloque_id != gobierno.bloque_id and b is not oposicion]
            con, contra = sum(b.votos(linea) for b in terceros), sum(b.votos(contraria) for b in terceros)
        filas.append((votacion_id, acta.fecha, tipo, gobierno.gobierno_id, linea, oposicion and oposicion.bloque_id,
                      oposicion and oposicion.posicion, con, contra, disidencia, k, ausencias_alcanzaban(acta)))
        if tipo in NO_DISPUTADAS:
            continue
        for alcance in (FONDO, TODAS) if row["fase"] in FASES_DE_FONDO else (TODAS,):
            for b in bloques:
                if b.votantes + b.ausentes == 0:      # only SIN_VOTAR or chairing: it took no part, for or against
                    continue
                total = apoyo[(b.bloque_id, int(row["anio"]), gobierno.gobierno_id, alcance)]
                if linea is not None:
                    total["votaciones"] += 1
                    total["con"] += b.votos(linea)
                    total["contra"] += b.votos(contraria)
                    total["abstenciones"] += b.abstenciones
                    total["ausentes"] += b.ausentes
                if k is not None:
                    total["evaluables"] += 1
                    total["decisivas"] += b.votos(acta.resultado) >= k
    filas.sort()
    columnas = lambda names, rows: {name: [r[i] for r in rows] for i, name in enumerate(names)}
    return {
        "gobiernos": {name: [getattr(g, name) or None for g in gobiernos] for name in Gobierno.__dataclass_fields__},
        "votacion_dinamica": columnas(DINAMICA_COLUMNS, filas),
        "bloque_apoyo_anual": columnas(APOYO_COLUMNS, [(*key, *apoyo[key].values()) for key in sorted(apoyo) if any(apoyo[key].values())]),
    }
