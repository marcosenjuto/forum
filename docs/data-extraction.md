# Data Extraction — Tracking & Documentation

> Última actualización: 2026-07-29
> Estado: CKAN ✅ | PDF scraper 🔄 (single-PDF validado, batch pendiente)

---

## 1. Fuentes de Datos

### 1.1 CKAN API — datos.hcdn.gob.ar

| Dataset | Endpoint | Entidades | Registros |
|---------|----------|-----------|-----------|
| `legisladores` | `package_show` → `datastore_search` | `Legislador`, `Provincia` | 257 diputados actuales |
| `bloques-interbloques-e-integracion` | `package_show` → `datastore_search` | `Bloque` | ~20 bloques |
| `votaciones_nominales` | `package_show` → cabecera + detalles | `Ley`, `Voto` | 230K votos, 113K proyectos |
| `sesiones` | `package_show` → `datastore_search` | `Sesion` | 407 sesiones |

**Formato**: CSV via CKAN DataStore API. Paginación con `limit`/`offset`.

**Frecuencia de actualización**: CKAN se actualiza periódicamente. El ETL es idempotente (upserts).

### 1.2 PDF — Diarios de Sesiones (2010-2026)

| Propiedad | Valor |
|-----------|-------|
| **Ubicación** | `forum-data/pdf/` (336 archivos, 2.21 GB) |
| **Formato** | PDF con tablas de votación nominal + transcripciones de debate |
| **Parsers** | Python + pdfplumber (`backend/scripts/`) |
| **PDFs con tablas de votación** | 35 de 311 (los demás son transcripciones de debate) |
| **Votos extraíbles** | ~25,626 (batch completo estimado) |
| **Discursos extraíbles** | ~530 por PDF (sesión típica), 80+ oradores únicos |

**Endpoint en NestJS**:
- `POST /api/v1/admin/etl/single-pdf?pdf=/data/pdf/diario_XXXXXXX.pdf` — votos
- `POST /api/v1/admin/etl/all-pdfs` — batch votos
- `POST /api/v1/admin/etl/speeches?pdf=/data/pdf/diario_XXXXXXX.pdf` — discursos

---

## 2. Pipeline ETL

```
CKAN API ──→ CkanClientService ──→ EtlService.runFullEtl() ──→ PostgreSQL
PDF files ──→ PdfScraperService ──→ EtlService.processAllPdfs() ──→ PostgreSQL
```

### 2.1 Flujo CKAN

1. `fetchDiputados()` → `upsertProvincias()` → `upsertBloques()` → `upsertLegisladores()`
2. `fetchSesiones()` → `upsertSesiones()`
3. `fetchVotaciones()` → `upsertLeyesFromVotaciones()` + `upsertVotos()`
4. `fetchProyectos()` → `upsertLeyes()`

### 2.2 Flujo PDF

1. `PdfScraperService.scrapeAllPdfs(pdfDir)` → ejecuta `extract_votaciones.py`
2. `upsertLeyesFromVotaciones(pdfVotaciones)` → bulk insert/update `leyes`
3. `upsertVotos(pdfVotaciones)` → name matching → bulk insert `votos`

---

## 3. Problemas de Compatibilidad & Inconsistencias

### 3.1 Name Matching — CKAN vs PDF

| Problema | Causa | Solución |
|----------|-------|----------|
| **Acentos** | CKAN: `HERNÁNDEZ`, PDF: `HERNANDEZ` | `NFD` strip: `normalize('NFD').replace(/[\u0300-\u036f]/g, '')` |
| **Nombres compuestos** | CKAN: `Araujo Hernández, Jorge Neri`, PDF: `ARAUJO HERNANDEZ JORGE` | Bidirectional prefix match |
| **Apellidos compuestos** | PDF: `DE LA SOTA, NATALIA` → split por coma | Comma-aware split en ETL |
| **Nombres parciales** | CKAN: `Agüero, Guillermo César`, PDF: `AGUERO GUILLERMO` | Prefix match (PDF ⊂ DB) |
| **Bloque confundido con apellido** | PDF: `De Trabajadores-unidad DIAZ, FERNANDA` | ~1.5% de error, parser no separa bien |

**Precisión actual**: 98.5% (520/528 en single-PDF test)

### 3.2 Caracteres Duplicados en PDF

**Problema**: pdfplumber renderiza caracteres duplicados: `AAppeelllliiddoo`, `MMááss ddee llaa mmiittaadd`.

**Solución**: `re.sub(r'(.)\1+', r'\1', text)` en el parser Python.

### 3.3 Formato de Fechas

| Fuente | Formato | Normalización |
|--------|---------|---------------|
| CKAN | ISO 8601 (`2026-05-20T00:00:00`) | `new Date()` directo |
| PDF | `DD/MM/YYYY` | Convertir a `YYYY-MM-DD` en Python |

### 3.4 IDs de Leyes

**Problema**: PDFs distintos tienen actas con el mismo número (ej: `acta-18` en múltiples diarios).

**Solución**: `ley_id = f'{filename}-acta-{actaNro}'` → `diario_202605203-acta-18`.

### 3.5 Ghost Legislators (RESUELTO)

**Problema**: `upsertVotos()` auto-creaba legisladores con `fechaInicio: 2000-01-01` y `fechaFin: 2000-01-02` (1 día), resultando en 912 "legisladores" fantasma.

**Solución**: Inferencia de mandatos por fechas de voto → `generateMandatePeriods()` mapea a períodos reales (4 años, Dec 10 → Dec 9).

### 3.6 DISTRITO Duplicado en CKAN

**Problema**: CKAN cambió el formato de `DISTRITO` (ej: `"CIUDAD DE BUENOS AIRES"` vs `"Ciudad Autónoma de Buenos Aires"`), generando `externoId` duplicados.

**Solución**: `mapProvinciaNombre()` normaliza todas las variantes.

### 3.7 DELETE catastrófico de legisladores históricos (2026-07-29)

**Problema**: `DELETE FROM legisladores WHERE "externoId" LIKE 'hist-%'` borró los 657 legisladores históricos (no solo los 9 del test).

**Causa**: El prefijo `hist-` es compartido por TODOS los legisladores auto-creados, tanto del CKAN ETL como del PDF test.

**Solución**: Restauración desde backup (`forum_backup_2026-07-26.sql`). **Lección**: NUNCA usar `DELETE WHERE externoId LIKE 'hist-%'` sin un filtro adicional (ej: `AND id > X`).

### 3.8 Restauración incompleta de datos 2026 (2026-08-06)

**Síntoma**: Después de una restauración, la base conservaba sesiones y leyes hasta 2026, pero no mostraba votos 2026 ni intervenciones. El dump del 30/07 parecía contener datos antiguos, aunque el snapshot correcto sí los incluía.

**Causa**: Se estaba consultando una base activa distinta/incompleta respecto del dump `forum_backup_20260730_044857.dump`. La base activa tenía 407 sesiones y 113.603 leyes hasta 2026-06-30, pero `votos` solo llegaba a 2018 e `intervenciones` estaba vacía. El dump auditado contenía 520 votos 2026 y 597 intervenciones de `diario_202605203.pdf`.

**Recuperación aplicada**:

1. Se restauró el dump en una base temporal `forum_backup_audit`, sin tocar `forum_dev`.
2. Se creó un segundo backup de seguridad: `forum-data/backups/forum_dev_before_recovery_20260806_042541.dump`.
3. Se recuperaron selectivamente 218 legisladores faltantes, 3 leyes PDF, 520 votos y 597 intervenciones.
4. Cuando el `id` del backup no coincidía, se remapeó por `externoId`; no se sobrescribieron registros activos.
5. Se actualizaron las secuencias de PostgreSQL.

**Resultado validado**:

| Entidad | Resultado |
|---------|-----------|
| Sesiones | 407, hasta 2026-06-22 |
| Leyes | 113.606, hasta 2026-06-30 |
| Votos | 13.255 total; 520 de 2026 |
| Intervenciones | 597 de `diario_202605203.pdf` |
| Foreign keys rotas | 0 |

**Lección**: Antes de restaurar un dump completo hay que auditarlo en una base temporal. Para recuperar datos puntuales, usar inserción selectiva con remapeo por `externoId`; nunca ejecutar `pg_restore --clean` sobre la base activa sin confirmar fechas, conteos y tablas involucradas.


## 4. Puntos de Mejora

### 4.1 Parser de PDF — Votaciones

- [ ] **Apellidos compuestos con bloque**: `De Trabajadores-unidad DIAZ, FERNANDA` → el parser confunde el bloque con el apellido. Mejorar `parse_votos_table()` para detectar y separar correctamente.
- [ ] **Detección de tablas**: Actualmente escanea últimas 40 páginas. Podría ser más preciso detectando la estructura tabular.
- [ ] **Validación de output**: Agregar checks de sanidad (ej: ¿todos los nombres tienen coma? ¿los votos son valores válidos?).

### 4.2 Parser de PDF — Discursos (NUEVO)

- [ ] **Continuación multi-página**: Un discurso puede ocupar 3-4 páginas y el merge actual no siempre lo une correctamente.
- [ ] **Matching de Presidente/Secretario**: Filtrar correctamente para no contarlos como oradores válidos.
- [ ] **Discursos con interrupciones**: `Sr. X. – …(aplausos)…continúa…` se rompe cuando hay comentarios parentéticos largos.
- [ ] **Asociación O.D. → Ley**: El matcheo es exacto por número de O.D. Si la ley no existe en DB, el discurso queda sin ley asociada.
- [ ] **O.D. context bleeding**: Una página puede mencionar múltiples O.D. si el debate cambia de tema. Necesita tracking más granular.

### 4.3 Name Matching

- [ ] **Índice de similitud**: Usar Levenshtein o Jaro-Winkler para casos borderline.
- [ ] **Matching por provincia+bloque**: Si dos legisladores tienen el mismo apellido, desambiguar por distrito.
- [ ] **Log de unmatched**: Guardar nombres no matcheados para análisis post-ETL.

### 4.3 ETL

- [ ] **Idempotencia real**: `processSinglePdf()` y `processAllPdfs()` no deberían re-ejecutar leyes ya procesadas.
- [ ] **Progress tracking**: El ETL de PDFs tarda ~10 min para 311 archivos. Agregar progreso granular.
- [ ] **Rollback automático**: Si el ETL falla a mitad, revertir cambios parciales.
- [ ] **Safe DELETE**: Nunca usar wildcard DELETE sin scope limitado. Preferir `DELETE ... WHERE id IN (SELECT ...)`.

### 4.4 Frontend

- [ ] **Dropdown de años**: Debería mostrar todos los años con datos (actualmente limitado a 2008-2018 por el endpoint `/leyes/selector`).
- [ ] **Indicador de fuente**: Mostrar si un voto viene de CKAN o de PDF.

---

## 5. Comandos Útiles

### Backup completo verificado

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned
.\scripts\backup_database.ps1
```

El script genera el dump, manifiesto, SHA-256 y prueba la restauración en una base temporal. Ver `docs/backup-and-recovery.md`.

```bash
# ETL completo (CKAN + PDF)
curl -X POST http://localhost:3001/api/v1/admin/etl/trigger \
  -H "Authorization: Bearer $TOKEN"

# Test single PDF
curl -X POST 'http://localhost:3001/api/v1/admin/etl/single-pdf?pdf=/data/pdf/diario_202605203.pdf' \
  -H "Authorization: Bearer $TOKEN"

# Batch PDFs
curl -X POST http://localhost:3001/api/v1/admin/etl/all-pdfs \
  -H "Authorization: Bearer $TOKEN"

# Python script directo (dentro del container)
docker exec forum-backend python3 /app/scripts/extract_votaciones.py /data/pdf

# Backup
docker exec forum-postgres pg_dump -U forum_user forum_dev > forum_backup_$(date +%F).sql

# Restore
docker exec -i forum-postgres psql -U forum_user -d forum_dev < backup.sql
```

---

## 6. Esquema de Datos

```
provincias ──→ legisladores ──→ votos ←── leyes ←── sesiones
                  │                            │
bloques ──────────┘                            └── proyectos (CKAN)
                  │
                  └── favoritos ←── usuarios
```

## 7. Speech Extraction (Discursos de Debate)

### 7.1 Modelo de Datos

```prisma
model Intervencion {
  id           Int        @id @default(autoincrement())
  legisladorId Int
  legislador   Legislador @relation(fields: [legisladorId], references: [id], onDelete: Cascade)
  leyId        Int?
  ley          Ley?       @relation(fields: [leyId], references: [id], onDelete: SetNull)
  texto        String     @db.Text
  pagina       Int
  ordenDia     String?    @db.VarChar(50)
  fuente       String     @db.VarChar(200)
  externoId    String?    @unique @db.VarChar(100)

  @@index([legisladorId])
  @@index([leyId])
  @@index([fuente])
  @@map("intervenciones")
}
```

### 7.2 Pipeline de Extracción

```
PDF → extract_speeches.py (Python) → RawSpeech[] → matchSpeakers() → matchLeyes() → persistSpeeches() → DB
```

1. **Extracción** (`extract_speeches.py`):
   - Detecta layout a dos columnas via `page.within_bbox()`
   - Regex para patrones: `Diputado X:`, `Sr. X. –`, `Sra. X. –`
   - Merge de segmentos consecutivos del mismo orador
   - Tracking de O.D. context (orden del día)

2. **Matcheo de oradores** (`SpeechScraperService.matchSpeakers`):
   - Carga todos los legisladores de DB
   - Normaliza nombres: `NFD strip + uppercase`
   - Exact match → prefix match (PDF ⊂ DB)
   - Skip: PRESIDENTE, SECRETARIO (no son diputados)

3. **Matcheo de O.D. → Ley** (`SpeechScraperService.matchLeyes`):
   - Regex sobre título de ley: `O\.?\s*D\.?\s*(\d+)`
   - Match exacto: discurso `O.D. 84` → ley "O.D. 84 - RÉGIMEN DE ZONA FRÍA..."

4. **Persistencia** (`SpeechScraperService.persistSpeeches`):
   - `createMany` con `skipDuplicates` (externoId es unique)
   - Solo persiste discursos con legislador matcheado (los de PRESIDENTE/SECRETARIO se filtran)

### 7.3 Patrones de Speakers Detectados

| Patrón | Ejemplo | Matcheado a |
|--------|---------|-------------|
| `Diputado APELLIDO:` | `Diputado Martínez:` | LEGISLADOR |
| `Diputada APELLIDO:` | `Diputada Moreau:` | LEGISLADOR |
| `Sr. APELLIDO. –` | `Sr. Leiva. –` | LEGISLADOR |
| `Sra. APELLIDO. –` | `Sra. Frade. –` | LEGISLADOR |
| `Sr. Presidente (MENEM). –` | — | SKIP (presidente) |
| `Sr. Secretario. –` | — | SKIP (secretario) |

### 7.4 Resultados del Test Single-PDF

`diario_202605203.pdf` (sesión del 20/05/2026):

| Métrica | Valor |
|---------|-------|
| Discursos extraídos | 532 |
| Discursos con orador identificado | 284 (excluyendo PRESIDENTE/SECRETARIO) |
| Matcheados a legislador | 208 (73% de los identificados) |
| Persistidos en DB | 208 |
| Con ley asociada | ~150 (O.D. 18, 24, 25, 81, 84) |
| Oradores únicos | 80 |

**Top 5 oradores**:
- Leiva (Aldo): 13 intervenciones
- Giudici (Silvana): 10 intervenciones
- Olmos (Kelly): 7 intervenciones
- Propato (Agustina): 7 intervenciones
- Rossi (Alejandro): 7 intervenciones

### 7.5 Limitaciones Conocidas

- **Multi-página**: Un discurso largo (3-4 págs) se fragmenta si hay otro speaker intermedio
- **Comentarios parentéticos**: `(Aplausos.)` puede romper la detección
- **Presidente/Secretario**: Se matchean con `findLegisladorByName` por error si el presidente es legislador activo. **Fix**: skip explícito.
- **O.D. context**: Si una página debate múltiples O.D., se asigna el último detectado. **Fix**: tracking por párrafo, no por página.

## 8. Frontend — Discursos en el Hemiciclo

### 8.1 Endpoint

```
GET /api/v1/leyes/:id/intervenciones
```

Devuelve todas las intervenciones de la ley con datos del legislador (id, nombre, apellido, fotoUrl). Ordenadas por página.

### 8.2 Componente SpeechesSection

- Renderiza debajo del hemiciclo cuando hay una ley seleccionada
- Cada speech card muestra: nombre del diputado, página, O.D., texto
- Hover en una card → highlight en azul de la banca correspondiente en el SVG

### 8.3 Contexto compartido

`SpeechesContext` (React Context) propaga el `hoveredLegisladorId` entre el SpeechesSection y el Hemiciclo. La `Banca` recibe un prop `speechHighlighted` y cambia su stroke a azul (3px).