-- 0003 — ficha oficial de los diputados en ejercicio: profesión, nacimiento, email y comisiones.
--
-- Igual que 0001 y 0002: lleva la base de producción a la forma de api/schema.sql sin
-- reconstruirla; las filas llegan con el delta (forum-data/build/d1-delta-*).
--
--   npx wrangler d1 execute forum --remote --file migrations/0003_fichas.sql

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
