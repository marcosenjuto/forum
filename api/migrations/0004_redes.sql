-- 0004 — redes sociales de los diputados en ejercicio, según Wikidata.
--
-- Igual que las anteriores: lleva la base de producción a la forma de api/schema.sql sin
-- reconstruirla; las filas llegan con el delta (forum-data/build/d1-delta-*).
--
--   npx wrangler d1 execute forum --remote --file migrations/0004_redes.sql

CREATE TABLE persona_redes (
  persona_id     TEXT NOT NULL REFERENCES personas (persona_id),
  red            TEXT NOT NULL CHECK (red IN ('x', 'instagram', 'facebook', 'tiktok', 'youtube', 'linkedin')),
  usuario        TEXT NOT NULL,      -- sin "@", salvo en youtube: id de canal (UC…) o "@nombre"
  wikidata_id    TEXT NOT NULL,
  fecha_snapshot TEXT NOT NULL,
  PRIMARY KEY (persona_id, red)
) STRICT, WITHOUT ROWID;
