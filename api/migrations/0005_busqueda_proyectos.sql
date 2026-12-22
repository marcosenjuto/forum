-- 0005 — índice de búsqueda de proyectos ordenado por fecha e índice de votaciones sin quórum.
--
-- Solo agrega: la API ya publicada sigue usando proyectos_fts. Se aplica ANTES de publicar la API que
-- usa proyectos_busqueda_fts; la 0006, después. Es la misma vista y la misma tabla que en api/schema.sql.
--
--   npx wrangler d1 execute forum --remote --file migrations/0005_busqueda_proyectos.sql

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
INSERT INTO proyectos_busqueda_fts (proyectos_busqueda_fts) VALUES ('rebuild');
INSERT INTO proyectos_busqueda_fts (proyectos_busqueda_fts) VALUES ('optimize');

CREATE INDEX votaciones_sin_quorum ON votaciones (fecha_hora) WHERE quorum = 0;
