"""votaciones.fase / parte / grupo: the stage of the treatment read from the title (pipeline/votes/fase.py).

Titles are real ones from votaciones.hcdn.gob.ar (vote id in the comment).
"""
from __future__ import annotations

import pytest

from pipeline.votes.fase import asignar, clasificar, parte_de


@pytest.mark.parametrize("titulo, fase, parte", [
    # OD 1005 (2070-2075): the vote in general and its particular votes
    ("Exp. 11-JGM-2008 - Orden del Día 1005 - Votación en General.", "GENERAL", None),
    ("Exp. 11-JGM-2008 - Orden del Día 1005 - Artículo 8.Presupuesto General de la Administración Nacional", "PARTICULAR", "Artículo 8"),
    ("Exp. 11-JGM-2008 - O. del Día 1005 - Artículos 72-74-75 y 76 Presupuesto General", "PARTICULAR", "Artículos 72-74-75 y 76"),
    # OD 699 (6118/6119)
    ("O.D. 699 - ACTIVIDADES DE ELAB., ALMACENAJE, COMERCIALIZACIÓN. DICT. DE MAY. VOT EN GRAL", "GENERAL", None),
    ("O.D. 699 - ACTIVIDADES DE ELAB., ALMACENAJE, COMERCIALIZACIÓN. DICT. DE MAY. TÍTULO II.", "PARTICULAR", "Título II"),
    ("Exp. 27-PE-08 - Orden del Día 1167 - Art. 20-21-22.Proyecto de Ley", "PARTICULAR", "Artículos 20-21-22"),
    ("O.D. 7 - LEY DE BASES. TITULO II. CAPITULO III. ARTS. 24 AL 51.", "PARTICULAR", "Título II, Capítulo III, Artículos 24 al 51"),
    ("Exp. 57-S-04 * O.D. 764 *Cap. 6* Art 27 - Art. 29 y Art. 31.Régimen Federal", "PARTICULAR",
     "Capítulo 6, Artículo 27, Artículo 29, Artículo 31"),
    ("Expediente 140-S-04 Orden del día 1827 Titulo 5 Artículo 50.Proyecto de ley", "PARTICULAR", "Título 5, Artículo 50"),
    ("Exp. 74 - S - 04 -- Artículo nº4. Facultades Legislativas delegadas", "PARTICULAR", "Artículo 4"),
    ("Presupuesto General de la Administración Nacional para el ejercicio fiscal del año 1998 - Artículo 51º", "PARTICULAR", "Artículo 51"),
    ("O.D. 71 - LEY DE FINANCIAMIENTO DE UNIVERSIDADES NACIONALES. DICTAMEN DE MINORIA 2. NUEVO ARTICULO 8.", "PARTICULAR",
     "Nuevo artículo 8"),
    ("Exp. 60-PE-04 * Orden del Día 2696 * Nuevo Artículo. Proyecto de ley", "PARTICULAR", "Nuevo artículo"),
    ("O.D. 15 - LEY 19945 DE CEN. MODIF. SOBRE BOLETA UNICA PAPEL. vot en particular", "PARTICULAR", None),
    ("VOTACIÓN EN PARTICULAR ARTÍCULO 3 - DICTAMEN DE MAYORÍA EXPTE. 70-S-21", "PARTICULAR", "Artículo 3"),
    # one vote for both: GENERAL
    ("O.D. 573 - UNIVERSIDAD NACIONAL DE RIO TERCERO. CREACION. VOT. EN GRAL. Y PART.", "GENERAL", None),
    ("Código Penal. Modificación del artículo 72. Expediente 4506-D-2017 - Votación en General y Particular.", "GENERAL", None),
    ("Ley 20.840 - Subversión Económica Modificaciones - Vot Gral", "GENERAL", None),
    # an article that describes the bill is not a part voted on its own
    ("DICTAMEN DE MAYORÍA EXPTE. 70-S-21 SOBRE MODIF. DEL ART. 24 DE LA LEY DE IMPUESTO A LOS BIENES PERSONALES", "OTRA", None),
    ("Presupuesto General de la Administración Nacional para el ejercicio 2009", "OTRA", None),
    ("Régimen de contrato de trabajo para el personal de casas particulares.", "OTRA", None),
    ("Transferir a título gratuito a favor de la provincia de La Pampa", "OTRA", None),
    # motions
    ("APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. ESTÉVEZ, GABRIELA BEATRIZ.", "APARTAMIENTO", None),
    ("Moción de Apartamiento del Reglamento solicitada por el Diputado RECALDE, Héctor Pedro.", "APARTAMIENTO", None),
    ("Solicitud de Apartamiento del Reglamento del Dip. ACUÑA KUNZ del Expediente 3097-D-07", "APARTAMIENTO", None),
    ("MOCIÓN DE EMPLAZAMIENTO SOLICITADA POR EL DIP. JULIANO, PABLO.", "MOCION", None),
    ("Pedido de Pref.- Pedido de Informes al Poder Ejecutivo. Trat. sobre Tablas Exp 4744-D-08", "MOCION", None),
    ("Habilitación de tratam. s/tablas Exp 2343-D-04 y 566-D-05.. De ley.", "MOCION", None),
    ("Expediente Nro. 121-PE-02 -- Pedido de vuelta a comisión", "MOCION", None),
    ("Moción del Diputado Dumón para ingresar un nuevo artículo", "MOCION", None),
])
def test_clasificar(titulo, fase, parte):
    assert clasificar(titulo) == (fase, parte)


def test_a_repeated_part_is_named_once():
    assert parte_de("Artículo 16 - Artículo 16 con modificaciones") == "Artículo 16"


def _vote(votacion_id, titulo, orden_dia=None, reunion_no=26):
    return {"votacion_id": votacion_id, "periodo": 126, "reunion_no": reunion_no, "orden_dia": orden_dia, "titulo": titulo}


def test_grupo_joins_the_general_vote_and_its_particulars_of_one_sitting():
    rows = [
        _vote(2070, "Exp. 11-JGM-2008 - Orden del Día 1005 - Votación en General.", 1005),
        _vote(2071, "Exp. 11-JGM-2008 - Orden del Día 1005 - Artículo 8.Presupuesto", 1005),
        _vote(2075, "Exp. 11-JGM-2008 - O. del Día 1005 - Artículos 72-74-75 y 76", 1005),
        _vote(3000, "Exp. 11-JGM-2008 - Orden del Día 1005 - Votación en General.", 1005, reunion_no=27),  # other sitting
        _vote(3001, "APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. X", 1005),                          # motions: never
        _vote(3002, "Exp. 5-D-08 - Votación en General."),                                                 # by file number
        _vote(3003, "Exp. 5-D-08 - Artículo 1."),
        _vote(3004, "Régimen de Reforma Laboral - Votación en General"),                                   # by title
        _vote(3005, "Régimen de Reforma Laboral - Artículo 3º"),
        _vote(3006, "Consejo de la Magistratura."),                                                        # alone
    ]
    asignar(rows, {3002: ["0005-D-2008"], 3003: ["0005-D-2008"]})
    grupo = {row["votacion_id"]: row["grupo"] for row in rows}
    assert grupo[2070] == grupo[2071] == grupo[2075] == "126-26-OD1005"
    assert grupo[3000] is None and grupo[3001] is None and grupo[3006] is None
    assert grupo[3002] == grupo[3003] == "126-26-0005-D-2008"
    assert grupo[3004] == grupo[3005] and grupo[3004].startswith("126-26-T")
    assert [row["fase"] for row in rows[:3]] == ["GENERAL", "PARTICULAR", "PARTICULAR"]
    assert rows[2]["parte"] == "Artículos 72-74-75 y 76"
