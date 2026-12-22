-- forum.db — esquema SQLite / Cloudflare D1 del observatorio.
--
-- Lo aplica pipeline/sqlite_build al construir forum-data/build/forum.db.
-- Reglas:
--   * Las tablas se llaman como los CSV de forum-data/normalized y sus columnas
--     como las del CSV. Las columnas marcadas "derivada" las completa el
--     constructor (pipeline/sqlite_build/derive.py), no vienen en el CSV.
--   * Fechas como texto ISO-8601: 'YYYY-MM-DD' o 'YYYY-MM-DDTHH:MM:SS' (hora
--     local de Buenos Aires, sin zona). Booleanos como INTEGER 0/1.
--   * Orden de creación = orden de carga = orden de claves foráneas.
--   * Cada filtro u orden que expone la API tiene un índice: en D1 se factura
--     por fila LEÍDA, no por fila devuelta.
--   * El texto de las intervenciones NO está acá: vive en forum_text.db
--     (schema_text.sql).

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE distritos (
  distrito_id TEXT PRIMARY KEY,
  nombre      TEXT NOT NULL,
  bancas      INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE periodos (
  periodo_id TEXT PRIMARY KEY,
  numero     INTEGER NOT NULL,
  tipo       TEXT NOT NULL,
  apertura   TEXT,
  inicio     TEXT NOT NULL,
  fin        TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX periodos_numero ON periodos (numero, inicio);

CREATE TABLE bloques (
  bloque_id TEXT PRIMARY KEY,
  nombre    TEXT NOT NULL,
  clave     TEXT NOT NULL,
  desde     TEXT,              -- derivada: primera fecha con miembros o votos
  hasta     TEXT,              -- derivada: última fecha con miembros o votos
  familia   TEXT,              -- agrupación de presentación (color estable entre cambios de nombre)
  es_basura INTEGER NOT NULL DEFAULT 0,   -- nombre de bloque no fiable (ruido de las actas): oculto por defecto
  personas  INTEGER NOT NULL DEFAULT 0,   -- derivada: personas distintas que lo integraron
  activo    INTEGER NOT NULL DEFAULT 0    -- derivada: tiene membresía vigente a meta.data_hasta
) STRICT, WITHOUT ROWID;

CREATE TABLE bloque_alias (
  alias     TEXT NOT NULL,
  bloque_id TEXT NOT NULL REFERENCES bloques (bloque_id),
  origen    TEXT NOT NULL,
  PRIMARY KEY (bloque_id, alias, origen)
) STRICT, WITHOUT ROWID;

-- rid: rowid explícito y estable (lo usa personas_fts; VACUUM no lo renumera).
CREATE TABLE personas (
  rid             INTEGER PRIMARY KEY,
  persona_id      TEXT NOT NULL UNIQUE,
  apellido        TEXT NOT NULL,
  nombre          TEXT NOT NULL,
  nombre_completo TEXT NOT NULL,
  nombre_clave    TEXT NOT NULL,
  genero          TEXT,
  origen          TEXT NOT NULL DEFAULT 'OFICIAL' CHECK (origen IN ('OFICIAL', 'DERIVADA')),
  revision_pendiente INTEGER NOT NULL DEFAULT 0,   -- identidad con dudas, pendiente de revisión manual
  desde           TEXT,       -- derivada: primer mandato (oficial o derivado de votaciones)
  hasta           TEXT,       -- derivada
  mandatos        INTEGER NOT NULL DEFAULT 0,   -- derivada: mandatos oficiales
  bloque_id       TEXT REFERENCES bloques (bloque_id),      -- derivada: último bloque conocido
  distrito_id     TEXT REFERENCES distritos (distrito_id),  -- derivada: último distrito conocido
  n_votos         INTEGER NOT NULL DEFAULT 0,   -- derivada
  n_intervenciones INTEGER NOT NULL DEFAULT 0   -- derivada
) STRICT;
CREATE INDEX personas_clave ON personas (nombre_clave, persona_id);

-- Ids que dejaron de existir (personas fusionadas) -> id canónico.
CREATE TABLE persona_id_alias (
  persona_id_alias TEXT PRIMARY KEY,   -- el id que ya no existe
  persona_id       TEXT NOT NULL REFERENCES personas (persona_id),
  foto_code        TEXT,
  justificacion    TEXT
) STRICT, WITHOUT ROWID;

CREATE TABLE persona_codigos (
  persona_id TEXT NOT NULL REFERENCES personas (persona_id),
  foto_code  TEXT NOT NULL,
  PRIMARY KEY (persona_id, foto_code)
) STRICT, WITHOUT ROWID;

-- Ficha oficial (hcdn.gob.ar) de los diputados en ejercicio el día de la recolección: foto actual, sin historial.
CREATE TABLE persona_fichas (
  persona_id     TEXT PRIMARY KEY REFERENCES personas (persona_id),
  slug           TEXT NOT NULL,      -- hcdn.gob.ar/diputados/<slug>/
  profesion      TEXT,
  nacimiento     TEXT,
  email          TEXT,
  fecha_snapshot TEXT NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE persona_comisiones (
  persona_id  TEXT NOT NULL REFERENCES personas (persona_id),
  orden       INTEGER NOT NULL,      -- por jerarquía del cargo y después alfabético
  comision    TEXT NOT NULL,
  comision_id TEXT,                  -- id del catálogo de datos abiertos; null si la comisión no figura ahí
  cargo       TEXT NOT NULL,
  PRIMARY KEY (persona_id, orden)
) STRICT, WITHOUT ROWID;

-- Cuentas según Wikidata (la edita cualquiera: no es un dato oficial) de los diputados en ejercicio: foto actual.
CREATE TABLE persona_redes (
  persona_id     TEXT NOT NULL REFERENCES personas (persona_id),
  red            TEXT NOT NULL CHECK (red IN ('x', 'instagram', 'facebook', 'tiktok', 'youtube', 'linkedin')),
  usuario        TEXT NOT NULL,      -- sin "@", salvo en youtube: id de canal (UC…) o "@nombre"
  wikidata_id    TEXT NOT NULL,
  fecha_snapshot TEXT NOT NULL,
  PRIMARY KEY (persona_id, red)
) STRICT, WITHOUT ROWID;

CREATE TABLE mandatos (
  mandato_id  TEXT PRIMARY KEY,
  persona_id  TEXT NOT NULL REFERENCES personas (persona_id),
  distrito_id TEXT NOT NULL REFERENCES distritos (distrito_id),
  inicio      TEXT NOT NULL,
  fin         TEXT NOT NULL,
  juramento   TEXT,
  cese        TEXT,
  desde       TEXT NOT NULL,
  hasta       TEXT NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX mandatos_persona ON mandatos (persona_id, desde);
CREATE INDEX mandatos_vigencia ON mandatos (desde, hasta);

CREATE TABLE mandatos_derivados (
  mandato_derivado_id TEXT NOT NULL,   -- no es único en la salida actual del pipeline
  persona_id          TEXT NOT NULL REFERENCES personas (persona_id),
  distrito_id         TEXT REFERENCES distritos (distrito_id),
  primera_votacion    TEXT NOT NULL,
  ultima_votacion     TEXT NOT NULL,
  votaciones          INTEGER NOT NULL,
  cobertura_oficial   TEXT
) STRICT;
CREATE INDEX mandatos_derivados_persona ON mandatos_derivados (persona_id, primera_votacion);

CREATE TABLE membresias_bloque (
  persona_id TEXT NOT NULL REFERENCES personas (persona_id),
  bloque_id  TEXT NOT NULL REFERENCES bloques (bloque_id),
  inicio     TEXT NOT NULL,
  fin        TEXT NOT NULL,
  mandato_id TEXT REFERENCES mandatos (mandato_id),
  PRIMARY KEY (persona_id, inicio, bloque_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX membresias_bloque_bloque ON membresias_bloque (bloque_id, inicio);

CREATE TABLE interbloques (
  interbloque_id     TEXT PRIMARY KEY,
  nombre             TEXT NOT NULL,
  presidente         TEXT,
  cantidad_declarada INTEGER,
  fecha_snapshot     TEXT NOT NULL,
  es_snapshot        INTEGER NOT NULL DEFAULT 1
) STRICT, WITHOUT ROWID;

CREATE TABLE membresias_interbloque (
  interbloque_id TEXT NOT NULL REFERENCES interbloques (interbloque_id),
  persona_id     TEXT NOT NULL REFERENCES personas (persona_id),
  bloque_id      TEXT REFERENCES bloques (bloque_id),
  nombre_fuente  TEXT,
  fecha_snapshot TEXT NOT NULL,
  es_snapshot    INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (interbloque_id, persona_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX membresias_interbloque_persona ON membresias_interbloque (persona_id);

CREATE TABLE reuniones (
  reunion_id TEXT PRIMARY KEY,
  periodo    INTEGER NOT NULL,
  reunion_no INTEGER NOT NULL,
  sesion_no  INTEGER,
  tipo       TEXT NOT NULL,
  camara     TEXT NOT NULL CHECK (camara IN ('DIPUTADOS', 'SENADO', 'ASAMBLEA')),
  inicio     TEXT NOT NULL,
  fin        TEXT,
  anio       INTEGER,                        -- derivada
  n_votaciones     INTEGER NOT NULL DEFAULT 0,  -- derivada
  n_intervenciones INTEGER NOT NULL DEFAULT 0   -- derivada
) STRICT, WITHOUT ROWID;
CREATE INDEX reuniones_inicio ON reuniones (inicio);
CREATE INDEX reuniones_periodo ON reuniones (periodo, reunion_no);

CREATE TABLE proyectos (
  rid               INTEGER PRIMARY KEY,
  proyecto_id       TEXT NOT NULL UNIQUE,
  expediente        TEXT NOT NULL,
  tipo              TEXT NOT NULL,
  titulo            TEXT NOT NULL,
  fecha             TEXT,
  camara_origen     TEXT,
  expediente_senado TEXT,
  publicacion_id    TEXT,
  autor             TEXT,
  anio              INTEGER,                      -- derivada
  ley_numero        INTEGER,                      -- derivada: primera ley asociada
  n_votaciones      INTEGER NOT NULL DEFAULT 0    -- derivada
) STRICT;
CREATE INDEX proyectos_fecha ON proyectos (fecha, proyecto_id);
CREATE INDEX proyectos_expediente ON proyectos (expediente);
CREATE INDEX proyectos_tipo ON proyectos (tipo, fecha);
CREATE INDEX proyectos_con_ley ON proyectos (fecha) WHERE ley_numero IS NOT NULL;
CREATE INDEX proyectos_con_votacion ON proyectos (fecha) WHERE n_votaciones > 0;

CREATE TABLE leyes (
  ley_numero            INTEGER NOT NULL,
  proyecto_id           TEXT REFERENCES proyectos (proyecto_id),
  expediente            TEXT,
  fecha_sancion         TEXT,
  camara_sancionadora   TEXT,
  primera_media_sancion TEXT,
  segunda_media_sancion TEXT
) STRICT;
CREATE INDEX leyes_proyecto ON leyes (proyecto_id);

CREATE TABLE votaciones (
  votacion_id           INTEGER PRIMARY KEY,
  periodo               INTEGER NOT NULL,
  reunion_no            INTEGER NOT NULL,
  sesion_no             INTEGER,
  numero                INTEGER,
  reunion_id            TEXT REFERENCES reuniones (reunion_id),
  fecha_hora            TEXT NOT NULL,
  anio                  INTEGER NOT NULL,
  titulo                TEXT NOT NULL,
  tipo                  TEXT,
  resultado             TEXT,
  tipo_mayoria          TEXT,
  base_mayoria          TEXT,
  presidente_nombre     TEXT,
  presidente_persona_id TEXT REFERENCES personas (persona_id),
  -- Conteos NULL en votaciones por signos (sin acta nominal).
  afirmativos           INTEGER,
  negativos             INTEGER,
  abstenciones          INTEGER,
  ausentes              INTEGER,
  sin_votar             INTEGER,
  presentes             INTEGER,
  quorum                INTEGER,
  margen                INTEGER,            -- afirmativos − negativos (con signo)
  orden_dia             TEXT,
  observaciones         TEXT,
  n_expedientes         INTEGER NOT NULL DEFAULT 0,
  pdf_url               TEXT,
  fuente_url            TEXT,
  video_url             TEXT,
  fecha                 TEXT,               -- derivada: date(fecha_hora)
  margen_abs            INTEGER,            -- derivada: |margen|
  -- Etapa del tratamiento, leída del título (pipeline/votes/fase.py). Al final
  -- de la tabla porque api/migrations/0001 las agrega con ALTER TABLE.
  fase                  TEXT CHECK (fase IN ('GENERAL', 'PARTICULAR', 'MOCION', 'APARTAMIENTO', 'OTRA')),
  parte                 TEXT,               -- 'Título II', 'Artículo 8', 'Artículos 72, 74, 75 y 76'…
  grupo                 TEXT                -- misma reunión y mismo proyecto/OD: la votación en general y sus particulares
) STRICT;
CREATE INDEX votaciones_fecha ON votaciones (fecha_hora);
CREATE INDEX votaciones_periodo ON votaciones (periodo, fecha_hora);
CREATE INDEX votaciones_reunion ON votaciones (reunion_id, fecha_hora);
CREATE INDEX votaciones_resultado ON votaciones (resultado, fecha_hora);
CREATE INDEX votaciones_margen ON votaciones (margen_abs, fecha_hora);
CREATE INDEX votaciones_grupo ON votaciones (grupo, fecha_hora) WHERE grupo IS NOT NULL;
CREATE INDEX votaciones_sin_quorum ON votaciones (fecha_hora) WHERE quorum = 0;

-- Una fila por banca impresa en el acta. persona_id es NULL en los renglones
-- que el pipeline no pudo identificar (es_placeholder = 1).
CREATE TABLE votos (
  votacion_id    INTEGER NOT NULL REFERENCES votaciones (votacion_id),
  orden          INTEGER NOT NULL,
  persona_id     TEXT REFERENCES personas (persona_id),
  bloque_id      TEXT REFERENCES bloques (bloque_id),
  distrito_id    TEXT REFERENCES distritos (distrito_id),
  valor          TEXT NOT NULL CHECK (valor IN ('AFIRMATIVO', 'NEGATIVO', 'ABSTENCION', 'AUSENTE', 'PRESIDENTE', 'SIN_VOTAR')),
  nombre_impreso TEXT,
  bloque_impreso TEXT,
  es_placeholder INTEGER NOT NULL DEFAULT 0,
  -- bloque_id es el bloque EFECTIVO; estas tres columnas dicen de dónde salió.
  bloque_id_impreso TEXT,            -- bloque según el acta
  bloque_padron_id  TEXT,            -- bloque según el padrón oficial ese día
  bloque_fuente  TEXT CHECK (bloque_fuente IN ('PADRON', 'IMPRESO', 'IMPRESO_ADELANTADO', 'IMPRESO_CURADO')),
  fecha          TEXT,               -- derivada: fecha de la votación (orden y filtro sin join)
  PRIMARY KEY (votacion_id, orden)
) STRICT, WITHOUT ROWID;
CREATE INDEX votos_persona ON votos (persona_id, fecha, votacion_id);

CREATE TABLE votacion_expedientes (
  votacion_id INTEGER NOT NULL REFERENCES votaciones (votacion_id),
  expediente  TEXT NOT NULL,
  proyecto_id TEXT REFERENCES proyectos (proyecto_id),
  fuente      TEXT,
  PRIMARY KEY (votacion_id, expediente)
) STRICT, WITHOUT ROWID;
CREATE INDEX votacion_expedientes_expediente ON votacion_expedientes (expediente);
CREATE INDEX votacion_expedientes_proyecto ON votacion_expedientes (proyecto_id);

-- Transmisiones de sesión del canal oficial de YouTube (pipeline/videos). Una
-- sesión de más de ~12 h queda en partes: parte 1, 2… por hora de inicio.
-- inicio_utc es la única fecha en UTC del esquema (así la publica YouTube).
CREATE TABLE reunion_videos (
  video_id   TEXT PRIMARY KEY,
  reunion_id TEXT REFERENCES reuniones (reunion_id),
  parte      INTEGER,
  titulo     TEXT NOT NULL,
  inicio_utc TEXT NOT NULL,
  duracion   INTEGER NOT NULL           -- segundos del video archivado
) STRICT, WITHOUT ROWID;
CREATE INDEX reunion_videos_reunion ON reunion_videos (reunion_id, parte);

-- Segundo del video de la sesión donde está cada votación. OFICIAL: lo trae el
-- acta; CALCULADO: hora de la votación − inicio de la transmisión − 5 min.
CREATE TABLE votacion_videos (
  votacion_id INTEGER PRIMARY KEY REFERENCES votaciones (votacion_id),
  video_id    TEXT NOT NULL,
  segundo     INTEGER NOT NULL,
  origen      TEXT NOT NULL CHECK (origen IN ('OFICIAL', 'CALCULADO'))
) STRICT;

-- reunion_id de diarios/temas/asistencia/intervenciones es la clave del diario
-- (misma forma que reuniones.reunion_id) y puede no existir en `reuniones`:
-- por eso no es clave foránea.
CREATE TABLE diarios (
  diario_id        TEXT PRIMARY KEY,
  fuente_pdf       TEXT NOT NULL,
  sha256           TEXT,
  fecha            TEXT,
  periodo          INTEGER,
  reunion_no       INTEGER,
  tipo             TEXT,
  tipo_impreso     TEXT,
  reunion_id       TEXT,
  reunion_match    TEXT,
  paginas          INTEGER,
  quorum_inicial_n INTEGER,
  turnos           INTEGER,
  presentes_n      INTEGER,
  ausentes_n       INTEGER,
  provisoria       INTEGER NOT NULL DEFAULT 0,   -- 1: "versión taquigráfica provisoria", no el diario definitivo
  fuente_url       TEXT                          -- PDF oficial en www3.hcdn.gob.ar
) STRICT, WITHOUT ROWID;
CREATE INDEX diarios_reunion ON diarios (reunion_id);

CREATE TABLE temas (
  tema_id    TEXT PRIMARY KEY,
  fuente_pdf TEXT,
  reunion_id TEXT,
  orden      INTEGER NOT NULL,
  numero     TEXT,
  nivel      INTEGER,
  titulo     TEXT,
  pagina     INTEGER,
  orden_dia  TEXT,
  n_intervenciones INTEGER NOT NULL DEFAULT 0   -- derivada
) STRICT, WITHOUT ROWID;
CREATE INDEX temas_reunion ON temas (reunion_id, orden);

CREATE TABLE tema_expedientes (
  tema_id     TEXT NOT NULL REFERENCES temas (tema_id),
  expediente  TEXT NOT NULL,
  proyecto_id TEXT REFERENCES proyectos (proyecto_id),
  PRIMARY KEY (tema_id, expediente)
) STRICT, WITHOUT ROWID;
CREATE INDEX tema_expedientes_expediente ON tema_expedientes (expediente);
CREATE INDEX tema_expedientes_proyecto ON tema_expedientes (proyecto_id);

-- Derivada: el constructor la calcula (pipeline/sqlite_build/debate.py) con los
-- temas del diario de la reunión de cada votación; no hay CSV. criterio es el
-- de la votación (orden_dia | expediente | apartamiento) y continuacion = 1
-- marca los tramos "Continuación de la consideración…" sumados al tema elegido.
CREATE TABLE votacion_temas (
  votacion_id  INTEGER NOT NULL REFERENCES votaciones (votacion_id),
  tema_id      TEXT NOT NULL REFERENCES temas (tema_id),
  criterio     TEXT NOT NULL CHECK (criterio IN ('orden_dia', 'expediente', 'apartamiento')),
  continuacion INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (votacion_id, tema_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX votacion_temas_tema ON votacion_temas (tema_id, votacion_id);

CREATE TABLE asistencia (
  reunion_id        TEXT NOT NULL,
  fuente_pdf        TEXT,
  persona_id        TEXT REFERENCES personas (persona_id),
  nombre_impreso    TEXT NOT NULL,
  estado            TEXT NOT NULL,
  categoria_impresa TEXT
) STRICT;
CREATE INDEX asistencia_reunion ON asistencia (reunion_id, estado);
CREATE INDEX asistencia_persona ON asistencia (persona_id, reunion_id);

-- Metadatos de cada turno de palabra. El texto completo y su índice de
-- búsqueda están en forum_text.db; acá queda solo un extracto.
CREATE TABLE intervenciones (
  intervencion_id TEXT PRIMARY KEY,
  reunion_id      TEXT,
  fuente_pdf      TEXT,
  fecha           TEXT NOT NULL,
  orden           INTEGER NOT NULL,
  persona_id      TEXT REFERENCES personas (persona_id),
  orador_impreso  TEXT NOT NULL,
  rol             TEXT NOT NULL CHECK (rol IN ('DIPUTADO', 'PRESIDENTE', 'SECRETARIO', 'MINISTRO', 'OTRO')),
  distrito_id     TEXT REFERENCES distritos (distrito_id),
  pagina_inicio   INTEGER,
  pagina_fin      INTEGER,
  palabras        INTEGER NOT NULL DEFAULT 0,
  acotaciones     INTEGER,
  tema_id         TEXT REFERENCES temas (tema_id),
  anio            INTEGER,     -- derivada
  bloque_id       TEXT REFERENCES bloques (bloque_id),   -- derivada: bloque del orador en esa fecha
  extracto        TEXT         -- derivada: primeros 280 caracteres del texto
) STRICT, WITHOUT ROWID;
CREATE INDEX intervenciones_fecha ON intervenciones (fecha, reunion_id, orden);
CREATE INDEX intervenciones_persona ON intervenciones (persona_id, fecha);
CREATE INDEX intervenciones_reunion ON intervenciones (reunion_id, orden);
CREATE INDEX intervenciones_tema ON intervenciones (tema_id, orden);
CREATE INDEX intervenciones_bloque ON intervenciones (bloque_id, fecha);

CREATE TABLE persona_stats_anual (
  persona_id          TEXT NOT NULL REFERENCES personas (persona_id),
  anio                INTEGER NOT NULL,
  bloque_id           TEXT REFERENCES bloques (bloque_id),
  distrito_id         TEXT REFERENCES distritos (distrito_id),
  votaciones_posibles INTEGER NOT NULL DEFAULT 0,
  afirmativos         INTEGER NOT NULL DEFAULT 0,
  negativos           INTEGER NOT NULL DEFAULT 0,
  abstenciones        INTEGER NOT NULL DEFAULT 0,
  ausentes            INTEGER NOT NULL DEFAULT 0,
  sin_votar           INTEGER NOT NULL DEFAULT 0,
  presentismo         REAL,
  votos_evaluables    INTEGER,
  lealtad_bloque      REAL,
  rebeldias           INTEGER,
  intervenciones      INTEGER,
  palabras            INTEGER,
  -- Asistencia OFICIAL por sesión (nómina del diario). Métrica distinta de presentismo (por votación).
  sesiones_posibles   INTEGER,
  sesiones_presente   INTEGER,
  asistencia_sesiones REAL,
  PRIMARY KEY (persona_id, anio)
) STRICT, WITHOUT ROWID;

CREATE TABLE persona_stats_periodo (
  persona_id          TEXT NOT NULL REFERENCES personas (persona_id),
  periodo             INTEGER NOT NULL,
  bloque_id           TEXT REFERENCES bloques (bloque_id),
  distrito_id         TEXT REFERENCES distritos (distrito_id),
  votaciones_posibles INTEGER NOT NULL DEFAULT 0,
  afirmativos         INTEGER NOT NULL DEFAULT 0,
  negativos           INTEGER NOT NULL DEFAULT 0,
  abstenciones        INTEGER NOT NULL DEFAULT 0,
  ausentes            INTEGER NOT NULL DEFAULT 0,
  sin_votar           INTEGER NOT NULL DEFAULT 0,
  presentismo         REAL,
  votos_evaluables    INTEGER,
  lealtad_bloque      REAL,
  rebeldias           INTEGER,
  intervenciones      INTEGER,
  palabras            INTEGER,
  sesiones_posibles   INTEGER,
  sesiones_presente   INTEGER,
  asistencia_sesiones REAL,
  PRIMARY KEY (persona_id, periodo)
) STRICT, WITHOUT ROWID;
CREATE INDEX persona_stats_periodo_periodo ON persona_stats_periodo (periodo, bloque_id);
CREATE INDEX persona_stats_anual_anio ON persona_stats_anual (anio, bloque_id);

CREATE TABLE bloque_stats_anual (
  bloque_id                 TEXT NOT NULL REFERENCES bloques (bloque_id),
  anio                      INTEGER NOT NULL,
  miembros                  INTEGER NOT NULL DEFAULT 0,
  votaciones                INTEGER NOT NULL DEFAULT 0,
  votaciones_divididas      INTEGER,
  cohesion_rice_media       REAL,
  cohesion_rice_media_total REAL,
  acuerdo_3_medio           REAL,
  presentismo               REAL,
  votaciones_con_posicion   INTEGER,
  tasa_exito                REAL,
  miembros_max_simultaneos  INTEGER,
  PRIMARY KEY (bloque_id, anio)
) STRICT, WITHOUT ROWID;

CREATE TABLE bloque_stats_periodo (
  bloque_id                 TEXT NOT NULL REFERENCES bloques (bloque_id),
  periodo                   INTEGER NOT NULL,
  miembros                  INTEGER NOT NULL DEFAULT 0,
  votaciones                INTEGER NOT NULL DEFAULT 0,
  votaciones_divididas      INTEGER,
  cohesion_rice_media       REAL,
  cohesion_rice_media_total REAL,
  acuerdo_3_medio           REAL,
  presentismo               REAL,
  votaciones_con_posicion   INTEGER,
  tasa_exito                REAL,
  miembros_max_simultaneos  INTEGER,
  PRIMARY KEY (bloque_id, periodo)
) STRICT, WITHOUT ROWID;
CREATE INDEX bloque_stats_anual_anio ON bloque_stats_anual (anio, miembros);

CREATE TABLE cohesion_bloque_votacion (
  votacion_id          INTEGER NOT NULL REFERENCES votaciones (votacion_id),
  bloque_id            TEXT NOT NULL REFERENCES bloques (bloque_id),
  afirmativos          INTEGER NOT NULL DEFAULT 0,
  negativos            INTEGER NOT NULL DEFAULT 0,
  abstenciones         INTEGER NOT NULL DEFAULT 0,
  ausentes             INTEGER NOT NULL DEFAULT 0,
  sin_votar            INTEGER NOT NULL DEFAULT 0,
  votantes             INTEGER,
  posicion_mayoritaria TEXT,
  rice                 REAL,
  acuerdo_3            REAL,
  fecha                TEXT,     -- derivada: fecha de la votación
  PRIMARY KEY (votacion_id, bloque_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX cohesion_bloque ON cohesion_bloque_votacion (bloque_id, fecha, votacion_id);

-- Cada par una sola vez, persona_a < persona_b.
CREATE TABLE similitud_personas (
  anio          INTEGER NOT NULL,
  persona_a     TEXT NOT NULL REFERENCES personas (persona_id),
  persona_b     TEXT NOT NULL REFERENCES personas (persona_id),
  comparables   INTEGER NOT NULL,
  coincidencias INTEGER NOT NULL,
  indice        REAL NOT NULL,
  PRIMARY KEY (anio, persona_a, persona_b)
) STRICT, WITHOUT ROWID;
CREATE INDEX similitud_personas_b ON similitud_personas (anio, persona_b, persona_a);

CREATE TABLE similitud_bloques (
  anio          INTEGER NOT NULL,
  bloque_a      TEXT NOT NULL REFERENCES bloques (bloque_id),
  bloque_b      TEXT NOT NULL REFERENCES bloques (bloque_id),
  comparables   INTEGER NOT NULL,
  coincidencias INTEGER NOT NULL,
  indice        REAL NOT NULL,
  PRIMARY KEY (anio, bloque_a, bloque_b)
) STRICT, WITHOUT ROWID;

CREATE TABLE persona_coords (
  anio               INTEGER NOT NULL,
  persona_id         TEXT NOT NULL REFERENCES personas (persona_id),
  x                  REAL NOT NULL,
  y                  REAL NOT NULL,
  varianza_explicada REAL,
  PRIMARY KEY (anio, persona_id)
) STRICT, WITHOUT ROWID;

-- Calidad del mapa de cada año (varianza explicada por eje y bloques ancla).
CREATE TABLE persona_coords_anual (
  anio       INTEGER PRIMARY KEY,
  personas   INTEGER,
  votaciones INTEGER,
  varianza_x REAL,
  varianza_y REAL,
  ancla_x    TEXT,
  ancla_y    TEXT
) STRICT;

CREATE TABLE reunion_stats (
  periodo              INTEGER NOT NULL,
  reunion_no           INTEGER NOT NULL,
  reunion_id           TEXT REFERENCES reuniones (reunion_id),
  fecha                TEXT NOT NULL,
  votaciones           INTEGER NOT NULL DEFAULT 0,
  votaciones_nominales INTEGER NOT NULL DEFAULT 0,
  presentes_min        INTEGER,
  presentes_max        INTEGER,
  presentes_mediana    REAL,
  ausentes_mediana     REAL,
  primera_votacion     TEXT,
  ultima_votacion      TEXT,
  duracion_min         INTEGER,
  PRIMARY KEY (periodo, reunion_no, fecha)
) STRICT, WITHOUT ROWID;
CREATE INDEX reunion_stats_fecha ON reunion_stats (fecha);
CREATE INDEX reunion_stats_reunion ON reunion_stats (reunion_id);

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

-- Las columnas del pipeline más tres que agrega el constructor.
CREATE TABLE cobertura_anual (
  anio                   INTEGER PRIMARY KEY,
  votaciones             INTEGER NOT NULL DEFAULT 0,
  votaciones_nominales   INTEGER NOT NULL DEFAULT 0,
  votos                  INTEGER NOT NULL DEFAULT 0,
  personas               INTEGER NOT NULL DEFAULT 0,
  bloques                INTEGER NOT NULL DEFAULT 0,
  pct_identidad_oficial  REAL,
  pct_identidad_derivada REAL,
  pct_sin_identidad      REAL,
  intervenciones         INTEGER,
  reuniones              INTEGER NOT NULL DEFAULT 0,   -- derivada
  diarios                INTEGER NOT NULL DEFAULT 0,   -- derivada
  proyectos              INTEGER NOT NULL DEFAULT 0    -- derivada
) STRICT;

-- ── Búsqueda de texto (FTS5, contenido externo: no duplica el texto) ────────
-- unicode61 + remove_diacritics 2: "educacion" encuentra "educación".
CREATE VIRTUAL TABLE personas_fts USING fts5 (
  nombre_completo,
  content = 'personas', content_rowid = 'rid',
  tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3 4'
);
CREATE VIRTUAL TABLE votaciones_fts USING fts5 (
  titulo,
  content = 'votaciones', content_rowid = 'votacion_id',
  tokenize = 'unicode61 remove_diacritics 2'
);
-- El rowid de este índice es la fecha y el número del proyecto: días desde 1970 × 1 000 000 + los seis
-- dígitos de 'HCDNnnnnnn'. Recorrerlo de mayor a menor es el orden de la lista (fecha DESC,
-- proyecto_id DESC) y un rango de fechas es un rango de rowid (api/src/routes/proyectos.ts). Sin fecha,
-- día 0. El constructor verifica que proyecto_id y fecha tengan esa forma (check_proyectos). La vista va en
-- ese mismo orden porque llenar un índice FTS5 con rowids salteados escribe el doble.
CREATE VIEW proyectos_busqueda AS
  SELECT CAST(strftime('%s', coalesce(fecha, '1970-01-01')) AS INTEGER) / 86400 * 1000000
           + CAST(substr(proyecto_id, 5) AS INTEGER) AS fid,
         titulo, autor
    FROM proyectos
   ORDER BY fecha, proyecto_id;
CREATE VIRTUAL TABLE proyectos_busqueda_fts USING fts5 (
  titulo, autor,
  content = 'proyectos_busqueda', content_rowid = 'fid',
  tokenize = 'unicode61 remove_diacritics 2', detail = 'column', columnsize = 0
);
