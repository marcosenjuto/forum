-- 0002 — videos de las sesiones en YouTube y el segundo de cada votación.
--
-- Igual que 0001: lleva la base de producción a la forma de api/schema.sql sin
-- reconstruirla; las filas llegan con el delta (forum-data/build/d1-delta-*).
--
--   npx wrangler d1 execute forum --remote --file migrations/0002_videos.sql

CREATE TABLE reunion_videos (
  video_id   TEXT PRIMARY KEY,
  reunion_id TEXT REFERENCES reuniones (reunion_id),
  parte      INTEGER,
  titulo     TEXT NOT NULL,
  inicio_utc TEXT NOT NULL,
  duracion   INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX reunion_videos_reunion ON reunion_videos (reunion_id, parte);

CREATE TABLE votacion_videos (
  votacion_id INTEGER PRIMARY KEY REFERENCES votaciones (votacion_id),
  video_id    TEXT NOT NULL,
  segundo     INTEGER NOT NULL,
  origen      TEXT NOT NULL CHECK (origen IN ('OFICIAL', 'CALCULADO'))
) STRICT;
