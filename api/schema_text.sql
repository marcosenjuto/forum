-- forum_text.db — texto completo de las intervenciones y su índice FTS5.
--
-- Va en una segunda base (binding DB_TEXT) porque el texto (~110 MB) más el
-- índice no entran junto con el resto en una base D1 del plan gratuito
-- (500 MB). La API busca acá y cruza por intervencion_id con forum.db en código
-- (D1 no permite ATTACH ni joins entre bases).
--
-- Las columnas de filtro están duplicadas a propósito: así una búsqueda con
-- filtros (persona, bloque, año, reunión…) se resuelve entera en esta base.

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE intervenciones_texto (
  rid             INTEGER PRIMARY KEY,
  intervencion_id TEXT NOT NULL UNIQUE,
  reunion_id      TEXT,
  fecha           TEXT NOT NULL,
  anio            INTEGER,
  orden           INTEGER NOT NULL,
  persona_id      TEXT,
  bloque_id       TEXT,
  distrito_id     TEXT,
  rol             TEXT NOT NULL,
  tema_id         TEXT,
  palabras        INTEGER NOT NULL DEFAULT 0,
  texto           TEXT NOT NULL
) STRICT;

CREATE VIRTUAL TABLE intervenciones_fts USING fts5 (
  texto,
  content = 'intervenciones_texto', content_rowid = 'rid',
  tokenize = 'unicode61 remove_diacritics 2'
);
