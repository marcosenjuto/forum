# Respaldo y recuperación

No hay una base de datos viva que respaldar. La API es de solo lectura y sus dos bases SQLite
se **reconstruyen** desde los archivos crudos con el pipeline, de forma determinista: mismas
entradas, mismas bases (mismo `build_id`).

## Qué hay que respaldar

Lo único irreemplazable son los archivos crudos de `forum-data/` (la carpeta no está en git):

| Archivo | Por qué importa |
|---|---|
| `forum-data/hcdn_datos_abiertos_bundle.json` | Datos abiertos de la HCDN. Se recolectan a mano desde un navegador (los sitios oficiales rechazan clientes automáticos). |
| `forum-data/hcdn_votaciones_actas.json` (y `hcdn_votaciones_listado.json`) | Actas de votaciones nominales desde 1993. Misma recolección manual. |
| `forum-data/hcdn_periodos_parlamentarios.csv` | Tabla de períodos parlamentarios. |
| `forum-data/hcdn_diputados_fichas.json` | Fichas oficiales de los diputados en ejercicio. El sitio solo publica la versión del día: una recolección vieja no se puede repetir. |
| `forum-data/wikidata_redes.json` | Redes sociales según Wikidata. Se puede volver a bajar (`python -m pipeline.redes.collect`), pero el resultado cambia con las ediciones. |
| `forum-data/pdf/diario_*.pdf` | Diarios de sesiones. Son el insumo más pesado y el más lento de volver a juntar. |

Conviene guardar una copia de esos archivos fuera de la máquina cada vez que se recolectan datos
nuevos. Alcanza con copiar la carpeta (o comprimirla); no hace falta ninguna herramienta.

## Qué NO hace falta respaldar

Todo esto se regenera:

| Carpeta | Se regenera con |
|---|---|
| `forum-data/raw/`, `forum-data/normalized/` | `python -m pipeline run all` (y `python -m pipeline stage speeches` si cambiaron los PDF) |
| `forum-data/build/` (`forum.db`, `forum_text.db`, volcados `.sql`) | `python -X utf8 -m pipeline stage sqlite` |
| `forum-data/cache/` | Caché de extracción de los PDF; se rehace sola (ahorra tiempo, nada más) |
| `api/.wrangler/` | `cd api && npm run db:seed` |

Guardar además una copia de `forum-data/build/forum.db` y `forum_text.db` es opcional: sirve para
volver a levantar la API sin esperar al pipeline, no como respaldo de datos.

## Recuperar desde cero

```bash
# con los archivos crudos restaurados en forum-data/
python -m pipeline run all
python -X utf8 -m pipeline stage sqlite
cd api && npm install && npm run db:seed && npm run dev
```

Para comprobar que la reconstrucción es la esperada: `forum-data/build/build.json` y
`GET /api/v1/meta/build` informan el `build_id`, las filas por tabla y el tamaño de cada base.

## En producción (cuando se despliegue)

Las bases de D1 también son copias reconstruibles: actualizar datos es importar una
reconstrucción nueva (ver «Producción» en [`api.md`](api.md)). Si se usa una base nueva por
cada actualización, la anterior queda como vuelta atrás inmediata.

## Archivos heredados

Los `*.sql` de la raíz del repositorio y `forum-data/backups/` son volcados de la base Postgres
del sistema anterior. Ya no se usan ni se pueden restaurar en el stack actual; se conservan
solo como archivo histórico.
