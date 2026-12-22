-- 0006 — borra lo que la API dejó de usar y calcula las estadísticas del planificador.
--
-- Va DESPUÉS de publicar la API que usa proyectos_busqueda_fts (0005): la anterior falla al buscar
-- proyectos sin proyectos_fts. Ninguna consulta de la API usaba estos índices.
--
--   npx wrangler d1 execute forum --remote --file migrations/0006_indices_sobrantes.sql

-- Falla, y no se borra nada, si falta la 0005 o si el índice nuevo no coincide con la tabla.
INSERT INTO proyectos_busqueda_fts (proyectos_busqueda_fts, rank) VALUES ('integrity-check', 1);

DROP TABLE proyectos_fts;

DROP INDEX intervenciones_anio;
DROP INDEX proyectos_anio;
DROP INDEX votaciones_anio;
DROP INDEX reuniones_anio;
DROP INDEX personas_bloque;
DROP INDEX personas_distrito;
DROP INDEX leyes_numero;

-- Al final, para que las estadísticas (sqlite_stat1) salgan de los índices que quedan.
PRAGMA optimize;
