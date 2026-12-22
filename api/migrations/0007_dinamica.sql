-- 0007 — dinámica política: gobiernos, tipo de cada votación y apoyo al gobierno por bloque y año.
--
-- Solo agrega tablas vacías: la API ya publicada no las usa. Va ANTES del delta que trae las filas (exige el
-- mismo esquema en las dos bases) y antes de publicar la API que las lee. Después del delta hay que correr
-- `PRAGMA optimize` para que los índices nuevos tengan estadísticas: acá todavía no hay nada que medir.
--
--   npx wrangler d1 execute forum --remote --file migrations/0007_dinamica.sql

-- Bloque del partido del Presidente en cada período (pipeline/analytics/gobiernos.csv, curado a mano). Un
-- gobierno tiene más de una fila si su bloque cambió de nombre; en cada fecha hay uno solo.
CREATE TABLE gobiernos (
  gobierno_id TEXT NOT NULL,
  presidencia TEXT NOT NULL,
  desde       TEXT NOT NULL,
  hasta       TEXT,                  -- NULL: en funciones
  bloque_id   TEXT NOT NULL REFERENCES bloques (bloque_id),
  PRIMARY KEY (gobierno_id, bloque_id)
) STRICT, WITHOUT ROWID;

-- Dinámica política de cada votación desde el primer gobierno de la tabla anterior. Reglas:
-- pipeline/analytics/dinamica.py y docs/propuestas/dinamica-politica.md.
CREATE TABLE votacion_dinamica (
  votacion_id              INTEGER PRIMARY KEY REFERENCES votaciones (votacion_id),
  fecha                    TEXT NOT NULL,
  tipo                     TEXT NOT NULL CHECK (tipo IN ('SIN_DATOS', 'CONSENSO', 'TRANSVERSAL', 'GOBIERNO_VS_OPOSICION',
                                                         'GOBIERNO_Y_OPOSICION', 'SIN_ALINEAMIENTO')),
  gobierno_id              TEXT NOT NULL,
  linea_gobierno           TEXT CHECK (linea_gobierno IN ('AFIRMATIVO', 'NEGATIVO')),   -- NULL: el bloque oficial no tuvo mayoría
  oposicion_bloque_id      TEXT REFERENCES bloques (bloque_id),   -- el no oficialista con más bancas en esa votación
  posicion_oposicion       TEXT,
  terceros_con_gobierno    INTEGER,  -- votos A/N de los demás bloques; NULL sin línea del gobierno
  terceros_contra_gobierno INTEGER,
  disidencia               REAL,     -- parte de los emitidos distinta a la mayoría de su propio bloque
  votos_para_cambiar       INTEGER,  -- NULL antes de 2011 o sin mayoría requerida en el acta
  ausencias_alcanzaban     INTEGER   -- 1: con todos los ausentes del lado perdedor cambiaba el resultado
) STRICT;
CREATE INDEX votacion_dinamica_tipo ON votacion_dinamica (tipo, fecha, votacion_id);

-- Votaciones disputadas (ni consenso ni sin datos). alcance FONDO: fases GENERAL y OTRA; TODAS: las cinco.
CREATE TABLE bloque_apoyo_anual (
  bloque_id    TEXT NOT NULL REFERENCES bloques (bloque_id),
  anio         INTEGER NOT NULL,
  gobierno_id  TEXT NOT NULL,        -- en la clave: diciembre puede tener dos gobiernos
  alcance      TEXT NOT NULL CHECK (alcance IN ('FONDO', 'TODAS')),
  votaciones   INTEGER NOT NULL,     -- con línea del gobierno
  con          INTEGER NOT NULL,     -- bancas sumadas de esas votaciones
  contra       INTEGER NOT NULL,
  abstenciones INTEGER NOT NULL,
  ausentes     INTEGER NOT NULL,
  evaluables   INTEGER NOT NULL,     -- con votos_para_cambiar
  decisivas    INTEGER NOT NULL,     -- aportó al lado ganador al menos esos votos
  PRIMARY KEY (bloque_id, anio, gobierno_id, alcance)
) STRICT, WITHOUT ROWID;
CREATE INDEX bloque_apoyo_anual_anio ON bloque_apoyo_anual (anio, alcance);
