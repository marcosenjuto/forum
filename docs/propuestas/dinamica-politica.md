# Propuesta: dinámica política de las votaciones

Estado: **decisiones A–D aprobadas el 2026-12-22; etapas 1 (datos), 2 (votación) y 3 (bloque) implementadas en
local, sin publicar. Etapa 4: comparación entre bloques y Metodología, implementadas en local; el filtro por tipo en
Votaciones, en curso.** Fecha: 2026-12-21. Cifras medidas sobre
`forum-data/build/forum.db` (datos hasta el 17-12-2026), abierta en solo lectura.

Marcas: **[V]** verificado contra la base o el código. **[P]** propuesto, a construir.

**Corrección del 2026-12-22.** El cálculo comparaba con la opción más votada, no con la ganadora como dice la regla de
`CONSENSO`. La diferencia es una sola votación: la 5793 (fideicomisos, 9-10-2025), 126 a 7 y rechazada porque hacían
falta 129. Pasó de `CONSENSO` a `SIN_ALINEAMIENTO`, y por eso suben en uno los totales de disputadas (1.258; 391 desde
el 10-12-2023), los terceros decisivos (158) y las ausencias que alcanzaban (34). El apoyo al gobierno no cambia: ese
día no hubo línea.

## 1. Problema y objetivo

Hoy forum muestra cómo votó cada uno y cuán unido estuvo cada bloque. No contesta tres preguntas:

1. **¿Qué clase de pelea fue?** (tipo de votación)
2. **¿Quién podía cambiar el resultado?** (bloques decisivos)
3. **¿Quién sostiene al gobierno, y quién se ausenta en vez de oponerse?** (apoyo en cuatro partes)

**Dentro del alcance:** Diputados, por votación y por bloque, desde el 10-12-2007 (los decisivos, desde 2011).

**Fuera:** Senado, ranking por diputado, predicción, "ideología", intención detrás de una ausencia,
cambios de bloque y embudo legislativo.

## 2. Definiciones

### 2.1 Línea del gobierno

Es la posición mayoritaria (más del 50 % de los votos emitidos, `posicion_mayoritaria`) del **bloque
del partido del Presidente**. Sin esa mayoría, con abstención mayoritaria o con menos de 3 votantes,
**no hay línea** y la votación no entra en el apoyo.

| Desde | Hasta | Presidencia | `bloque_id` | Bancas del bloque [V] |
|---|---|---|---|---|
| 2007-12-10 | 2015-12-09 | C. Fernández de Kirchner | `frente-para-la-victoria-pj` | 84 a 129 |
| 2015-12-10 | 2019-12-09 | Macri | `union-pro`, luego `pro` (desde dic. 2017) | 41 a 55 |
| 2019-12-10 | 2023-12-09 | A. Fernández | `frente-de-todos` | 118 a 120 |
| 2023-12-10 | hoy | Milei | `la-libertad-avanza` | 37 a 95 |

- [V] Los `bloque_id` existen y tienen votos en esas fechas. **La base no dice quién gobierna**: la
  correspondencia es conocimiento público, aprobada el 2026-12-22 (decisión A).
- [V] Solo 7 votaciones disputadas de 1.258 quedan sin línea.
- [V] En 2015-2019, tomar a PRO o a toda la coalición casi no cambia la línea: la UCR coincidió en
  300 de 305 votaciones comparadas y la Coalición Cívica en 288 de 305.
- Antes del 10-12-2007 no se calcula: las membresías de bloque no tienen fecha, y entre 2003 y 2005
  `justicialista` mezcla oficialistas y opositores.

**Principal oposición:** el bloque no oficialista con más bancas en esa votación. **Terceros:** el resto.

### 2.2 Tipo de votación

Se aplica la **primera** regla que se cumple, así que cada votación tiene un solo tipo.

| # | Tipo | Regla | Ejemplo real [V] |
|---|---|---|---|
| 1 | `SIN_DATOS` | El acta no trae votos | 11 votaciones de 2020 |
| 2 | `CONSENSO` | Menos del 10 % de los emitidos (abstenciones incluidas) no acompañó la opción ganadora (la que ganó, no la más votada). Con empate o sin resultado no hay ganadora ni consenso | Acuerdo con la AELC, 27-11-2026: 215 a 4 |
| 3 | `TRANSVERSAL` | Al menos el 15 % de los emitidos fue distinto a la mayoría de su propio bloque | Aborto, 14-6-2018: 129 a 125, 25 % en disidencia |
| 4 | `GOBIERNO_VS_OPOSICION` | El gobierno y la principal oposición votaron opuesto (a favor / en contra) | Reforma electoral, 16-12-2026: 139 a 113 |
| 5 | `GOBIERNO_Y_OPOSICION` | Los dos votaron igual y otros en contra | Consenso fiscal, 29-1-2020: 157 a 54 |
| 6 | `SIN_ALINEAMIENTO` | Lo demás: uno de los dos se abstuvo, se partió o no tuvo línea | Presupuesto con cambios del Senado, 17-11-2020: 139 a 20, con 83 abstenciones (el PRO se abstuvo) |

"Disputada" en este documento es todo lo que no es `CONSENSO` ni `SIN_DATOS`.

Distribución [V]:

| Año | Consenso | Gob. vs. opos. | Gob. y opos. | Transversal | Sin alineam. | Sin datos |
|---|--:|--:|--:|--:|--:|--:|
| 2007 (desde 10-12) | 3 | 12 | 0 | 0 | 0 | 0 |
| 2008 | 62 | 58 | 5 | 0 | 7 | 0 |
| 2009 | 66 | 35 | 7 | 0 | 11 | 0 |
| 2010 | 26 | 27 | 3 | 1 | 1 | 0 |
| 2011 | 34 | 14 | 6 | 1 | 0 | 0 |
| 2012 | 57 | 34 | 10 | 1 | 1 | 0 |
| 2013 | 64 | 38 | 4 | 0 | 1 | 0 |
| 2014 | 60 | 48 | 4 | 0 | 12 | 0 |
| 2015 | 34 | 21 | 3 | 0 | 1 | 0 |
| 2016 | 59 | 124 | 2 | 1 | 4 | 0 |
| 2017 | 69 | 72 | 6 | 3 | 6 | 0 |
| 2018 | 28 | 70 | 2 | 1 | 4 | 0 |
| 2019 | 39 | 45 | 5 | 2 | 5 | 0 |
| 2020 | 42 | 34 | 3 | 2 | 7 | 11 |
| 2021 | 36 | 26 | 3 | 1 | 2 | 0 |
| 2022 | 39 | 31 | 4 | 1 | 4 | 0 |
| 2023 | 24 | 24 | 0 | 0 | 7 | 0 |
| 2024 | 26 | 150 | 2 | 0 | 2 | 0 |
| 2025 | 8 | 105 | 0 | 1 | 2 | 0 |
| 2026 | 41 | 126 | 0 | 1 | 2 | 0 |
| **Total (2.086)** | **817** | **1.094** | **69** | **16** | **79** | **11** |

**La regla transversal funciona [V]:** sin mirar el tema, detecta matrimonio igualitario (2010), identidad
de género (2011), aborto (2018 y 2020) y el acuerdo con el FMI (2022), que partió al Frente de Todos.

**El tipo solo no alcanza [V]:** el 87 % de las disputadas (1.094 de 1.258) es gobierno contra oposición.
Por eso esa etiqueta lleva dos datos más:

- **Quién ganó:** si el resultado coincidió con la línea del gobierno.
- **De qué lado quedaron los terceros:** con el gobierno (≥ 2/3 de sus votos a favor o en contra), con la
  oposición (≤ 1/3) o divididos. Desde el 10-12-2023, en votaciones de fondo (ver 2.5):

| Terceros | Votaciones | Ganó el gobierno |
|---|--:|--:|
| Con el gobierno | 36 | 34 |
| Divididos | 31 | 8 |
| Con la oposición | 8 | 0 |

**"Definida por ausencias" no es un tipo.** Puede pasar en cualquiera de los otros, así que va como
**marca aparte**: el resultado habría cambiado si todos los ausentes votaban con el lado perdedor.
Pasó en 34 de las 391 disputadas desde el 10-12-2023 [V].

### 2.3 Bloques decisivos

**Votos para cambiar el resultado** (`k`): la menor cantidad de votos del lado ganador que, pasándose al
otro lado, daba vuelta el resultado. **Un bloque es decisivo si aportó al menos `k` votos al lado ganador.**

El umbral depende del acta:

| Base | Total sobre el que se calcula |
|---|---|
| Votos emitidos | Afirmativos + negativos. **Las abstenciones no cuentan** |
| Legisladores presentes | `presentes`. Abstenerse equivale a no acompañar |
| Miembros del cuerpo | 257. Abstenerse o faltar equivale a no acompañar |

"Más de la mitad" y "la mitad más uno" exigen superar la mitad; 2/3 y 3/4 admiten la igualdad. Con empate
exacto y mayoría simple, no se aprueba.

**¿Reproduce el resultado oficial? [V]**

| Período | Votaciones con votos | No coinciden |
|---|--:|--:|
| 2011-2026, con mayoría informada | 1.751 | **0** |
| Sin mayoría informada (casi todo antes de 2011), suponiendo mayoría simple | 1.385 | 67 (4,8 %) |

- Contar las abstenciones dentro de "votos emitidos" sí genera errores: por eso se excluyen.
- Solo 32 + 3 + 1 votaciones usan "presentes", y ahí todas las bases probadas coinciden: esa regla es
  consistente con los datos, pero no queda demostrada por ellos.
- **Conclusión:** la métrica es sólida desde 2011. Antes, `k` queda en `null` y la pantalla no la muestra.

**Ejemplos [V]**

- **Mayoría simple.** Inviolabilidad de la propiedad privada, en general, 21-10-2026: 124 a 119, `k = 3`.
  Decisivos además de LLA: PRO (11), UCR (6), Provincias Unidas (5) y Argentina Federal (4).
- **Miembros del cuerpo.** Reforma electoral, 16-12-2026: 139 afirmativos, hacían falta 129, `k = 11`.
  Decisivos además de LLA: PRO (12) y Provincias Unidas (11). La UCR, con 6, no.
- **Dos tercios.** Expte. 15-PE-2024, 11-9-2024: 153 a 87, rechazada, `k = 7`. Con 7 votos más eran 160
  de 240, exactamente dos tercios.

**Cómo leerlo.** Es un "qué pasaba si": supone que el bloque cambia entero y los demás no reaccionan. No
prueba que haya negociado. Los bloques grandes son decisivos casi siempre: LLA lo fue en 239 de 391, UxP
en 128. Lo informativo son los terceros: hubo al menos uno decisivo en 158 de 391 (PRO 134, UCR 102).

### 2.4 Apoyo al gobierno

Para cada bloque, en las votaciones **disputadas** con línea del gobierno, cuatro partes que suman 100 %:

- **Con el gobierno:** votó igual que la línea.
- **En contra:** votó lo opuesto.
- **Se abstuvo.**
- **Ausente.**

Se suman las bancas de cada votación. Presidir la sesión y figurar "sin votar" no cuentan. Se muestra
siempre la cantidad de votaciones; con menos de 10, solo los números, sin porcentaje [P].

**Ejemplo [V]:** Innovación Federal en 2025 (35 votaciones de fondo): 23 % con, 25 % en contra, 4 %
abstención y **48 % ausente**. Un índice único lo mostraría como tibio; las cuatro partes muestran que
casi la mitad de las veces no estuvo.

### 2.5 Leyes enteras o también artículos

**Hay que separarlas.** Una ley votada artículo por artículo pesa decenas de veces: la Ley de Bases
(OD 7, abril de 2024) sola aporta 35 votaciones disputadas. Desde el 10-12-2023, de 391 disputadas, 200 son artículos, 71
apartamientos y 39 mociones.

Propongo dos alcances: **de fondo** (por defecto) = fases `GENERAL` y `OTRA`; **todas** = las cinco fases.
`OTRA` tiene que entrar porque ahí quedan los decretos y las **insistencias ante vetos**, que no dicen
"en general" en el título. A cambio, entra algún trámite, como "Plan de labor" [V].

El alcance cambia la lectura [V] (desde el 10-12-2023):

| Bloque | Alcance | Votaciones | Con | Contra | Abst. | Ausente |
|---|---|--:|--:|--:|--:|--:|
| PRO | De fondo | 80 | 79,9 % | 4,6 % | 3,5 % | 12,0 % |
| | Todas | 389 | 81,2 % | 6,0 % | 2,0 % | 10,8 % |
| UCR | De fondo | 80 | 58,4 % | 28,0 % | 4,0 % | 9,6 % |
| | Todas | 389 | 61,9 % | 24,0 % | 4,4 % | 9,7 % |
| Innovación Federal | De fondo | 67 | 48,6 % | 19,3 % | 5,0 % | 27,1 % |
| | Todas | 321 | 48,7 % | 22,1 % | 2,5 % | 26,6 % |
| **Provincias Unidas** | **De fondo** | **23** | **42,2 %** | **30,8 %** | **11,2 %** | **15,8 %** |
| | Todas | 147 | 25,4 % | 48,7 % | 10,2 % | 15,7 % |

Provincias Unidas pasa de "más bien opositor" a "más bien acompaña" según qué se cuente.

## 3. Diseño [P]

### 3.1 Datos

Se calcula en el pipeline (Python, puro y testeable) y se guarda. La API solo lee.

- **`pipeline/analytics/gobiernos.csv`**: `gobierno_id, presidencia, desde, hasta, bloque_id`. Curado a
  mano y versionado, como `bloque_familias.csv`. Un cambio de gobierno es una fila nueva.
- **`pipeline/analytics/dinamica.py`**: las reglas de la sección 2. Entrada: `votaciones` y
  `cohesion_bloque_votacion`, que ya tiene los conteos por bloque.

| Tabla nueva | Clave | Columnas | Filas |
|---|---|---|--:|
| `gobiernos` | `gobierno_id, bloque_id` | presidencia, desde, hasta | 5 |
| `votacion_dinamica` | `votacion_id` | fecha, tipo, gobierno, línea del gobierno, principal oposición y su posición, votos de terceros con / contra el gobierno, disidencia, votos para cambiar, ausencias alcanzaban | 3.160 como máximo |
| `bloque_apoyo_anual` | `bloque_id, anio, gobierno_id, alcance` | votaciones, con, contra, abstenciones, ausentes, evaluables, decisivas | ~1.460 |

`gobierno_id` está en la clave porque diciembre puede tener dos gobiernos. Índice de
`votacion_dinamica`: `(tipo, fecha, votacion_id)`.

**Costo.** [V] Una base de prueba con esas columnas, 3.160 y 1.800 filas ocupó **0,66 MB**, contra 401 MB
usados de 500. La carga inicial escribe unas **10.000 filas** con índices (estimado), contra 100.000 por
día del plan gratuito. Los bloques decisivos de una votación **no se guardan**: salen de comparar `k` con
los conteos que `GET /votaciones/:id` ya lee.

**Publicación.** Migración nueva `0007_dinamica.sql` y después el delta de `pipeline/sqlite_build/delta.py`,
que exige el mismo esquema en las dos bases. La API nueva se publica **después** de la migración.

### 3.2 API

| Ruta | Cambio |
|---|---|
| `GET /votaciones` | Cada fila trae `dinamica: { tipo, ganoGobierno, terceros } \| null`. Filtro nuevo `conflicto=` (uno o varios tipos) |
| `GET /votaciones/:id` | `dinamica` completa: línea del gobierno, principal oposición, `votosParaCambiar`, `ausenciasAlcanzaban`. Cada bloque suma `decisivo: boolean \| null` |
| `GET /bloques/:id/apoyo` | Serie por año y gobierno. `alcance=fondo\|todas` |
| `GET /analitica/apoyo-gobierno` | Todos los bloques de un año, para compararlos. `anio`, `alcance` |

El filtro se llama `conflicto` porque `tipo` ya significa NOMINAL o SIGNOS. Costo de lectura: una fila más
por votación listada, por clave primaria.

### 3.3 Pantallas

| Componente nuevo | Dónde | Qué muestra |
|---|---|---|
| `features/votaciones/components/TipoVotacionBadge.tsx` | `VotacionMeta` y `VotacionTitulo` (vía `marca`) | "Gobierno contra oposición · ganó el gobierno". Usa `Badge`; la regla va en un `Tooltip` |
| `features/votaciones/components/BloquesDecisivos.tsx` | Ficha de votación, pegado a `VotacionTotales` | "Alcanzaba con que cambiaran **3 votos**" y los `BlocChip` con sus votos, terceros primero |
| `features/bloques/components/ApoyoAlGobierno.tsx` | Página del bloque, debajo de `BloqueIndicadores` | Por cada gobierno del año elegido: total de todo ese gobierno en cuatro partes (`StackedShareBar`), cantidad de votaciones, en cuántas fue decisivo y una fila por año. Selector de alcance (`Segmented`) |
| `features/analisis/components/ApoyoPorBloque.tsx` | Análisis, `/analisis/apoyo` | Todos los bloques de un año, una fila por bloque: bancas, % con el gobierno, barra de cuatro partes y votaciones. Orden por apoyo o por bancas; los de menos de 10 votaciones, al final y solo con números. Una sección por gobierno si hubo dos |
| `features/metodologia/components/ReglasDinamica.tsx` | Metodología, `#dinamica` | Las reglas de la sección 2 en lenguaje llano y el bloque de cada presidencia, leído de la base (`GET /gobiernos`) |

- El dato va primero: en la votación, ni título ni explicación antes de los "3 votos". Año, gobierno y
  cantidad de votaciones van en un renglón (`MetaLine`).
- `BloquesDecisivos` no aparece si `k` es `null` o si fue consenso.
- En el bloque oficialista, `ApoyoAlGobierno` no aparece: sería medirlo contra sí mismo.
- **"Con el gobierno" no usa el verde de "a favor"**: apoyar al gobierno a veces es votar en contra. Hacen
  falta dos colores propios en `tokens.css`; abstención y ausencia reutilizan los actuales.
- Textos en `shared/domain/dinamica.ts` y `metricas.ts`. Las reglas completas van en Metodología.

## 4. Riesgos y límites

- **La línea del gobierno es una aproximación.** Es cómo votó su bloque, no lo que pidió la Casa Rosada.
- **Solo hay votaciones nominales.** No se ven acuerdos previos, votaciones a mano alzada ni sesiones
  que fracasaron por falta de quórum.
- **Una ausencia no explica el motivo.** Puede ser licencia, viaje o decisión. No se le atribuye intención.
- **Comparar gobiernos engaña:** cambian la agenda y el tamaño del bloque oficial (37 a 129 bancas).
- **El umbral del 15 % es una elección.** Con 10 % entrarían unas 30 votaciones más, varias por
  abstenciones. Queda como constante con nombre y documentada en Metodología.
- **`CONSENSO` no es "votación no dividida"** de la cohesión actual, que ignora las abstenciones: 79
  votaciones que hoy cuentan como casi unánimes acá no son consenso. Metodología tiene que decirlo.
- **`fase` se lee del título**, así que hereda sus errores.

## 5. Plan por etapas

**Etapa 1. Datos.** `gobiernos.csv`, `dinamica.py`, tablas, migración.
- Tests: una prueba por regla y por orden de precedencia; umbral para cada tipo y base; empates, bloque
  ausente y cambio de gobierno en diciembre; migraciones y delta.
- Listo cuando: 0 resultados distintos desde 2011; los tipos suman el total; las 16 transversales y los
  tres ejemplos de 2.3 dan lo mismo que este documento.

**Etapa 2. Votación.** API, `TipoVotacionBadge` y `BloquesDecisivos`.
- Tests: contrato, `filas-leidas` (el filtro usa el índice), render con y sin `k`.
- Listo cuando: el dato entra en el primer pantallazo en celular y una votación de 2008 no muestra decisivos.

**Etapa 3. Bloque.** `GET /bloques/:id/apoyo` y `ApoyoAlGobierno`.
- Tests: las cuatro partes suman 100 %; bloque oficialista; menos de 10 votaciones; cambio de alcance.
- Listo cuando: Provincias Unidas e Innovación Federal dan las cifras de este documento.

**Etapa 4. Comparación y Metodología.** `ApoyoPorBloque`, filtro por tipo en Votaciones y textos de reglas.

Las etapas 2 y 3 dependen de la 1, pero no entre sí.

## 6. Decisiones aprobadas

Las cuatro se aprobaron el 2026-12-22 como estaban recomendadas.

| | Decisión | Aprobado |
|---|---|---|
| **A** | ¿Es correcta la tabla de gobiernos, con PRO solo (sin UCR ni Coalición Cívica) para 2015-2019? | **Sí.** Mismo criterio para todos: el partido del Presidente. Así la UCR muestra su apoyo en vez de darlo por hecho |
| **B** | ¿Qué cuenta por defecto para el apoyo? | **De fondo** (`GENERAL` + `OTRA`), con opción de ver todas |
| **C** | ¿"Decisivo" es cambiar de lado o alcanza con que se retire? | **Cambiar de lado.** Retirarse es más exigente: en mayorías simples desde dic. 2023, el PRO pasa de 110 a 57 |
| **D** | ¿Umbral transversal del 15 %? | **Sí** |
