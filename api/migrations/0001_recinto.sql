-- 0001 — datos para el explorador jerárquico Período → Sesión → Temario → Votación → Debate.
--
-- Lleva una base construida con el esquema anterior (producción) a la forma de
-- api/schema.sql sin reconstruirla: después de esto, el delta de filas
-- (forum-data/build/d1-delta-*/d1_delta.py) completa los valores nuevos.
-- Las columnas van al final de cada tabla, igual que en schema.sql, así una base
-- migrada y una reconstruida tienen exactamente las mismas columnas en el mismo
-- orden (lo verifica pipeline/tests/test_migrations.py).
--
--   npx wrangler d1 execute forum --remote --file migrations/0001_recinto.sql

-- votaciones: etapa del tratamiento leída del título.
ALTER TABLE votaciones ADD COLUMN fase TEXT CHECK (fase IN ('GENERAL', 'PARTICULAR', 'MOCION', 'APARTAMIENTO', 'OTRA'));
ALTER TABLE votaciones ADD COLUMN parte TEXT;
ALTER TABLE votaciones ADD COLUMN grupo TEXT;
CREATE INDEX votaciones_grupo ON votaciones (grupo, fecha_hora) WHERE grupo IS NOT NULL;

-- diarios: versión provisoria y URL oficial del PDF.
ALTER TABLE diarios ADD COLUMN provisoria INTEGER NOT NULL DEFAULT 0;
ALTER TABLE diarios ADD COLUMN fuente_url TEXT;

-- tema_expedientes: los temas en que se trató un proyecto (/proyectos/:id → tratamientos).
CREATE INDEX tema_expedientes_proyecto ON tema_expedientes (proyecto_id);

-- votacion_temas: el vínculo votación ↔ tema del diario, antes recalculado en cada request.
CREATE TABLE votacion_temas (
  votacion_id  INTEGER NOT NULL REFERENCES votaciones (votacion_id),
  tema_id      TEXT NOT NULL REFERENCES temas (tema_id),
  criterio     TEXT NOT NULL CHECK (criterio IN ('orden_dia', 'expediente', 'apartamiento')),
  continuacion INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (votacion_id, tema_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX votacion_temas_tema ON votacion_temas (tema_id, votacion_id);
