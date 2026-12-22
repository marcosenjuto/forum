/**
 * Contrato de respuestas de la API (/api/v1). Interfaces TypeScript puras, sin
 * dependencias: el frontend puede importarlas o copiar este archivo tal cual.
 *
 * Fechas: 'YYYY-MM-DD'. Fecha y hora: 'YYYY-MM-DDTHH:mm:ss' SIN zona (hora de
 * Buenos Aires tal como la publica la fuente).
 *
 * Los ids (persona, votación, intervención, bloque, proyecto, reunión) son
 * estables entre reconstrucciones de la base y seguros para usar en URLs:
 * otros servicios (p. ej. favoritos o comentarios) pueden referenciarlos.
 */

export type ISODate = string;
export type ISODateTime = string;

// ── Sobre ───────────────────────────────────────────────────────────────────

export interface ApiResponse<T, M = undefined> {
  data: T;
  meta?: M;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  /** true si hay más de `total` resultados: en búsquedas muy amplias el conteo y las páginas se cortan ahí. */
  totalEsMinimo?: boolean;
  totalPages: number;
  sort: string;
  order: 'asc' | 'desc';
}

export interface Paginated<T, X = unknown> {
  data: T[];
  meta: PageMeta & X;
}

export interface ApiError {
  error: {
    statusCode: number;
    code: string;
    message: string[];
    path: string;
  };
}

// ── Comunes ─────────────────────────────────────────────────────────────────

export type ValorVoto = 'AFIRMATIVO' | 'NEGATIVO' | 'ABSTENCION' | 'AUSENTE' | 'PRESIDENTE' | 'SIN_VOTAR';
export type RolOrador = 'DIPUTADO' | 'PRESIDENTE' | 'SECRETARIO' | 'MINISTRO' | 'OTRO';
export type OrigenPersona = 'OFICIAL' | 'DERIVADA';
export type Camara = 'DIPUTADOS' | 'SENADO';
export type CuerpoReunion = Camara | 'ASAMBLEA';
export type PosicionBloque = 'AFIRMATIVO' | 'NEGATIVO' | 'ABSTENCION' | 'EMPATE';

export interface BloqueRef {
  id: string;
  nombre: string;
  /** Agrupación de presentación (color estable entre cambios de nombre). */
  familia: string | null;
}

export type BloqueFuente = 'PADRON' | 'IMPRESO' | 'IMPRESO_ADELANTADO' | 'IMPRESO_CURADO';

/** Un valor de catálogo con la cantidad de filas que lo usan. */
export interface Conteo {
  valor: string;
  cantidad: number;
}
export interface DistritoRef {
  id: string;
  nombre: string;
}
export interface PersonaRef {
  id: string;
  nombreCompleto: string;
}

// ── Meta ────────────────────────────────────────────────────────────────────

export interface Health {
  status: 'ok';
  db: 'up';
  buildId: string;
  /** false si el Worker no tiene el binding DB_TEXT (sin búsqueda de discursos). */
  texto: boolean;
}

export interface BuildInfo {
  /** Cambia cada vez que se reconstruye la base; es el ETag de todas las respuestas. */
  buildId: string;
  schemaVersion: string;
  /** Última fecha con datos (votaciones o reuniones). */
  dataHasta: ISODate | null;
  /** Filas por tabla. */
  tablas: Record<string, number>;
  /** Tamaño en bytes de cada archivo SQLite. */
  bytes: { forum: number | null; forumText: number | null };
}

export interface CoberturaAnual {
  anio: number;
  reuniones: number;
  votaciones: number;
  votacionesNominales: number;
  votos: number;
  /** Personas y bloques con al menos un voto ese año. */
  personas: number;
  bloques: number;
  intervenciones: number;
  diarios: number;
  proyectos: number;
  /** % de votos cuya persona se identificó contra el padrón oficial / se derivó de las actas / quedó sin identificar. */
  pctIdentidadOficial: number | null;
  pctIdentidadDerivada: number | null;
  pctSinIdentidad: number | null;
}

/** GET /meta/catalogos: valores distintos (no nulos) de los campos enumerados, con conteos. */
export interface Catalogos {
  /** votaciones.tipoMayoria */
  tiposMayoria: Conteo[];
  /** votaciones.resultado */
  resultados: Conteo[];
  /** votaciones.tipo (NOMINAL | SIGNOS) */
  tiposVotacion: Conteo[];
  /** reuniones.tipo (tipo de sesión) */
  tiposReunion: Conteo[];
  /** reuniones.camara */
  camaras: Conteo[];
  /** intervenciones.rol */
  rolesIntervencion: Conteo[];
  /** asistencia.estado (nómina del diario) */
  estadosAsistencia: Conteo[];
}

export interface Cobertura {
  buildId: string;
  dataHasta: ISODate | null;
  anios: CoberturaAnual[];
  totales: Record<string, number>;
  /** Advertencias sobre los datos (Markdown), tal como las escribió el pipeline. null si no hay. */
  caveats: string | null;
}

// ── Catálogos ───────────────────────────────────────────────────────────────

/** Un tramo de una presidencia con el nombre que tenía el bloque del partido del Presidente: si cambió, hay más de uno. */
export interface GobiernoPeriodo {
  id: string;
  presidencia: string;
  desde: ISODate;
  /** null: en funciones. */
  hasta: ISODate | null;
  bloque: BloqueRef;
}

export interface Periodo {
  id: string;
  numero: number;
  tipo: 'ordinario' | 'prorroga' | 'extraordinario' | string;
  apertura: ISODate | null;
  inicio: ISODate;
  fin: ISODate;
}

export interface Distrito {
  id: string;
  nombre: string;
  bancas: number;
}

export interface InterbloqueMiembro {
  persona: PersonaRef;
  bloque: BloqueRef | null;
}

export interface Interbloque {
  id: string;
  nombre: string;
  presidente: string | null;
  cantidadDeclarada: number | null;
  fechaSnapshot: ISODate;
  esSnapshot: boolean;
  miembros: InterbloqueMiembro[];
}

// ── Bloques ─────────────────────────────────────────────────────────────────

export interface Bloque {
  id: string;
  nombre: string;
  desde: ISODate | null;
  hasta: ISODate | null;
  /** Tiene membresías vigentes a `dataHasta`. */
  activo: boolean;
  /** Agrupación de presentación: bloques de la misma familia comparten color aunque cambien de nombre. */
  familia: string | null;
  /** Nombre de bloque no fiable (ruido de las actas). Las listas los ocultan salvo `incluirBasura=true`. */
  esBasura: boolean;
  /** Personas distintas que lo integraron. */
  personas: number;
}

/** Estadísticas del bloque en el año o período pedido en GET /bloques. */
export interface BloqueStatsEmbebidas {
  anio: number | null;
  periodo: number | null;
  miembros: number;
  miembrosMaxSimultaneos: number | null;
  votaciones: number;
  votacionesDivididas: number | null;
  cohesionRiceMedia: number | null;
  presentismo: number | null;
  tasaExito: number | null;
}

/** Fila de GET /bloques: con `anio` o `periodo` trae `stats` (null si el bloque no tuvo actividad). */
export interface BloqueListado extends Bloque {
  stats?: BloqueStatsEmbebidas | null;
}

export interface BloqueStatsAnual {
  anio: number;
  miembros: number;
  votaciones: number;
  votacionesDivididas: number | null;
  cohesionRiceMedia: number | null;
  presentismo: number | null;
  tasaExito: number | null;
  miembrosMaxSimultaneos: number | null;
}

export interface BloqueMiembro {
  persona: PersonaRef;
  inicio: ISODate;
  fin: ISODate;
}

export interface BloqueDetalle extends Bloque {
  alias: string[];
  /** Membresías del padrón oficial (2008 en adelante), más recientes primero. */
  miembros: BloqueMiembro[];
  stats: BloqueStatsAnual[];
}

export interface CohesionPunto {
  votacionId: number;
  fecha: ISODate;
  titulo: string;
  resultado: string | null;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
  posicionMayoritaria: PosicionBloque | null;
  rice: number | null;
}

/** FONDO: votaciones en general y las que no son ni artículos, ni apartamientos, ni mociones. TODAS: también esas. */
export type AlcanceApoyo = 'fondo' | 'todas';

/**
 * Cómo votó un bloque frente al gobierno en un año, en las votaciones disputadas (ni consenso ni sin datos). Un año con
 * cambio de gobierno tiene dos filas. `con`, `contra`, `abstenciones` y `ausentes` son bancas sumadas votación por
 * votación, no personas.
 */
export interface BloqueApoyoAnual {
  anio: number;
  gobierno: { id: string; presidencia: string };
  /** El bloque es el del partido del Presidente en ese gobierno: se lo compara consigo mismo. */
  oficialista: boolean;
  /** Las que tuvieron línea del gobierno: su bloque votó mayoritariamente a favor o en contra. */
  votaciones: number;
  con: number;
  contra: number;
  abstenciones: number;
  ausentes: number;
  /** Disputadas con mayoría requerida conocida, haya o no línea del gobierno: puede superar a `votaciones`. 0 antes de 2011. */
  evaluables: number;
  /** De las evaluables, en cuántas aportó al lado ganador los votos que alcanzaban para cambiar el resultado. */
  decisivas: number;
}

/** Un bloque frente a un gobierno en un año, para compararlo con los demás. */
export interface ApoyoDeBloque extends Omit<BloqueApoyoAnual, 'anio' | 'gobierno' | 'oficialista'> {
  bloque: BloqueRef;
  /** Promedio de bancas por votación: las cuatro partes sobre `votaciones`. Sin quien preside ni quien figura sin votar. */
  bancas: number;
}

/** Todos los bloques de un año frente a cada gobierno que hubo. Vacío si ese año no hubo votaciones comparables. */
export interface ApoyoGobiernoAnual {
  anio: number;
  gobiernos: {
    gobierno: { id: string; presidencia: string };
    /** Bloque del partido del Presidente; si ese año cambió de nombre, el último. */
    bloque: BloqueRef;
    /** Las que tuvieron línea del gobierno, con cualquiera de esos nombres. */
    votaciones: number;
    /** Sin el del Presidente ni los `esBasura`, de más a menos bancas. */
    bloques: ApoyoDeBloque[];
  }[];
}

// ── Personas ────────────────────────────────────────────────────────────────

export interface PersonaResumen {
  id: string;
  apellido: string;
  nombre: string;
  nombreCompleto: string;
  genero: 'F' | 'M' | null;
  origen: OrigenPersona;
  /** Identidad con dudas, pendiente de revisión manual. */
  revisionPendiente: boolean;
  /** Último bloque/distrito conocido (o el del año pedido si se filtró por tiempo). */
  bloque: BloqueRef | null;
  distrito: DistritoRef | null;
  desde: ISODate | null;
  hasta: ISODate | null;
  /** Mandatos del padrón oficial. */
  mandatos: number;
  votos: number;
  intervenciones: number;
}

/** Estadísticas de la persona en el año o período pedido en GET /personas. */
export interface PersonaStatsEmbebidas {
  anio: number | null;
  periodo: number | null;
  /** Votaciones nominales en las que pudo votar. */
  votaciones: number;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  /** Votaciones en las que figura AUSENTE. */
  ausencias: number;
  sinVotar: number;
  presentismo: number | null;
  /** Asistencia oficial por sesión (solo por año). */
  sesionesPosibles: number | null;
  asistenciaSesiones: number | null;
  lealtadBloque: number | null;
  rebeldias: number | null;
  intervenciones: number | null;
  palabras: number | null;
}

/** Fila de GET /personas: con `anio` o `periodo` trae `stats` (null si no tuvo actividad). */
export interface PersonaListada extends PersonaResumen {
  stats?: PersonaStatsEmbebidas | null;
}

export interface Mandato {
  id: string;
  distrito: DistritoRef;
  inicio: ISODate;
  fin: ISODate;
  juramento: ISODate | null;
  cese: ISODate | null;
  /** Período efectivo en la banca. */
  desde: ISODate;
  hasta: ISODate;
}

/** Tramo de actividad reconstruido de las actas de votación (sin mandato oficial). */
export interface MandatoDerivado {
  distrito: DistritoRef | null;
  primeraVotacion: ISODate;
  ultimaVotacion: ISODate;
  votaciones: number;
  coberturaOficial: string | null;
}

export interface MembresiaBloque {
  bloque: BloqueRef;
  inicio: ISODate;
  fin: ISODate;
}

/** Datos de la ficha oficial (hcdn.gob.ar) tal como estaban en `fechaSnapshot`: foto de ese día, sin historial. */
export interface FichaOficial {
  /** Como la escribió el despacho, sin normalizar. */
  profesion: string | null;
  nacimiento: ISODate | null;
  /** Correo oficial de la Cámara. */
  email: string | null;
  url: string;
  /** Por jerarquía del cargo ("Presidencia", "Vicepresidencia 1ª", "Secretaría 2ª", "Vocal") y después alfabético. */
  comisiones: { nombre: string; cargo: string }[];
  fechaSnapshot: ISODate;
}

export type RedSocial = 'x' | 'instagram' | 'facebook' | 'tiktok' | 'youtube' | 'linkedin';

/** Cuenta de una red social según Wikidata: la edita cualquiera, no es un dato oficial. */
export interface CuentaRed {
  red: RedSocial;
  /** Sin "@", salvo en YouTube: "@nombre" o el id del canal (UC…). */
  usuario: string;
  url: string;
}

export interface PersonaDetalle extends PersonaResumen {
  /** Id canónico (igual a `id`). Si se pidió un id viejo (alias), difiere del pedido: conviene redirigir. */
  canonicalId: string;
  /** El alias con el que se pidió, o null si se pidió el id canónico. */
  redirigidoDesde: string | null;
  /** Códigos de foto del sitio de votaciones de la HCDN. */
  fotoCodes: string[];
  listaMandatos: Mandato[];
  mandatosDerivados: MandatoDerivado[];
  bloques: MembresiaBloque[];
  interbloqueActual: { id: string; nombre: string; fechaSnapshot: ISODate } | null;
  aniosConDatos: number[];
  /** Solo de quienes estaban en ejercicio el día de la recolección; null para el resto. */
  fichaOficial: FichaOficial | null;
  /** Una por red como máximo, en orden fijo; vacío si no hay. Solo de quienes están en ejercicio. */
  redes: CuentaRed[];
}

export interface PersonaStatsAnual {
  anio: number;
  bloque: BloqueRef | null;
  distrito: DistritoRef | null;
  votacionesPosibles: number;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
  sinVotar: number;
  presentismo: number | null;
  lealtadBloque: number | null;
  rebeldias: number | null;
  intervenciones: number | null;
  palabras: number | null;
  /** Asistencia OFICIAL por sesión (nómina del diario). No es comparable con `presentismo` (por votación). */
  sesionesPosibles: number | null;
  sesionesPresente: number | null;
  asistenciaSesiones: number | null;
}

/** GET /personas/:id/stats?por=periodo */
export type PersonaStatsPeriodo = Omit<PersonaStatsAnual, 'anio'> & { periodo: number };

export interface VotoDePersona {
  votacion: { id: number; fechaHora: ISODateTime; titulo: string; resultado: string | null };
  valor: ValorVoto;
  /** Bloque efectivo en esa votación. */
  bloque: BloqueRef | null;
  posicionBloque: PosicionBloque | null;
  /**
   * true si votó AFIRMATIVO/NEGATIVO/ABSTENCION distinto de la posición mayoritaria de su bloque.
   * null si no votó A/N/Abs, si el bloque no tuvo posición mayoritaria o si tuvo menos de 2 votantes.
   */
  disidente: boolean | null;
  bloqueFuente: BloqueFuente | null;
  bloqueImpresoId: string | null;
  bloquePadronId: string | null;
  /** Los mismos dos bloques, resueltos (incluye los que el catálogo oculta por esBasura). */
  bloqueImpresoRef: BloqueRef | null;
  bloquePadronRef: BloqueRef | null;
}

/** GET /personas/:id/asistencia: una fila por reunión en cuya nómina oficial (diario) figura. */
export interface AsistenciaDePersona {
  reunionId: string;
  fecha: ISODate | null;
  periodo: number | null;
  reunionNo: number | null;
  tipo: string | null;
  estado: string;
  categoriaImpresa: string | null;
  diarioId: string | null;
  fuentePdf: string | null;
}

export interface PersonaSimilar {
  persona: PersonaRef;
  bloque: BloqueRef | null;
  comparables: number;
  coincidencias: number;
  indice: number;
}

export interface PersonaSimilares {
  anio: number | null;
  minComparables: number;
  masSimilares: PersonaSimilar[];
  menosSimilares: PersonaSimilar[];
}

// ── Votaciones ──────────────────────────────────────────────────────────────

/**
 * Etapa del tratamiento, leída del título del acta (pipeline/votes/fase.py):
 * GENERAL (incluye "en general y en particular", una sola votación), PARTICULAR
 * (un artículo, título o capítulo), MOCION (de orden, preferencia, sobre tablas,
 * emplazamiento, vuelta a comisión, reconsideración), APARTAMIENTO (del
 * reglamento) y OTRA (el resto: títulos que solo nombran la ley, insistencias…).
 */
export type FaseVotacion = 'GENERAL' | 'PARTICULAR' | 'MOCION' | 'APARTAMIENTO' | 'OTRA';

export interface VotacionResumen {
  id: number;
  periodo: number;
  reunionNo: number;
  numero: number | null;
  reunionId: string | null;
  fechaHora: ISODateTime;
  titulo: string;
  /** NOMINAL | SIGNOS. En las votaciones por signos los conteos son null. */
  tipo: string | null;
  resultado: string | null;
  tipoMayoria: string | null;
  baseMayoria: string | null;
  afirmativos: number | null;
  negativos: number | null;
  abstenciones: number | null;
  ausentes: number | null;
  presentes: number | null;
  quorum: boolean | null;
  /** afirmativos − negativos. */
  margen: number | null;
  /** null solo en bases anteriores a la migración 0001. */
  fase: FaseVotacion | null;
  /** Qué parte se votó, si el título lo dice: 'Título II', 'Artículo 8', 'Artículos 72-74-75 y 76'. Solo en PARTICULAR. */
  parte: string | null;
  /**
   * Agrupa, dentro de una reunión, la votación en general con sus particulares del mismo
   * proyecto (misma OD; si no, mismo primer expediente; si no, mismo título sin la parte).
   * null si la votación queda sola o es una moción. Filtra `/votaciones?grupo=`.
   */
  grupo: string | null;
  /** Solo en `GET /votaciones` y `GET /votaciones/:id`. null antes del 10-12-2007. */
  dinamica?: DinamicaResumen | null;
}

/**
 * Tipo de conflicto político. CONSENSO: menos del 10 % de los votos no acompañó a la opción ganadora. TRANSVERSAL: 15 % o más
 * votó distinto a la mayoría de su bloque. Los otros comparan al bloque del Presidente con el principal bloque opositor.
 */
export type ConflictoVotacion =
  | 'CONSENSO'
  | 'TRANSVERSAL'
  | 'GOBIERNO_VS_OPOSICION'
  | 'GOBIERNO_Y_OPOSICION'
  | 'SIN_ALINEAMIENTO'
  | 'SIN_DATOS';

/** Con quién votaron los bloques que no son ni el oficialista ni la principal oposición. */
export type LadoTerceros = 'GOBIERNO' | 'OPOSICION' | 'DIVIDIDOS';

export interface DinamicaResumen {
  tipo: ConflictoVotacion;
  /** El resultado coincidió con la línea del gobierno. null si su bloque no tuvo línea o hubo empate. */
  ganoGobierno: boolean | null;
  terceros: LadoTerceros | null;
  /** Con todos los ausentes votando del lado perdedor cambiaba el resultado. null antes de 2011 o sin mayoría informada. */
  ausenciasAlcanzaban: boolean | null;
}

export interface DinamicaVotacion extends DinamicaResumen {
  /** Gobierno en esa fecha y el bloque del partido del Presidente. */
  gobierno: { id: string; presidencia: string; bloque: BloqueRef } | null;
  /** Posición mayoritaria de ese bloque; null si no llegó a 3 votos, se partió o se abstuvo. */
  lineaGobierno: 'AFIRMATIVO' | 'NEGATIVO' | null;
  /** El bloque no oficialista con más bancas en esa votación. */
  oposicion: { bloque: BloqueRef; posicion: PosicionBloque | null } | null;
  /** Votos a favor o en contra de los demás bloques, según coincidan o no con la línea del gobierno. */
  tercerosConGobierno: number | null;
  tercerosContraGobierno: number | null;
  /** Parte de los votos (abstenciones incluidas) distinta a la mayoría de su propio bloque, de 0 a 1. */
  disidencia: number | null;
  /** Mínimo de votos del lado ganador que, pasándose al otro, daba vuelta el resultado. null antes de 2011 o sin mayoría informada. */
  votosParaCambiar: number | null;
}

export interface VotacionBloque {
  bloque: BloqueRef;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
  sinVotar: number;
  posicionMayoritaria: PosicionBloque | null;
  rice: number | null;
  /** Aportó al lado ganador al menos `dinamica.votosParaCambiar` votos. null si ese número no se conoce. */
  decisivo: boolean | null;
}

export interface VotacionExpediente {
  expediente: string;
  proyecto: { id: string; tipo: string; titulo: string } | null;
}

/** El momento de la votación en el video completo de la sesión (YouTube). */
export interface VotacionVideoSesion {
  /** `watch?v=…&t=…s`: abre en ese segundo. */
  url: string;
  videoId: string;
  segundo: number;
  /**
   * false: el segundo lo publica el acta oficial. true: calculado con la hora de cierre de la votación y la
   * de inicio de la transmisión; abre unos 5 minutos antes del cierre (el error medido es de 0 a 3 minutos).
   */
  calculado: boolean;
}

export interface VotacionDetalle extends VotacionResumen {
  dinamica: DinamicaVotacion | null;
  sinVotar: number | null;
  presidente: { nombre: string | null; persona: PersonaRef | null };
  ordenDia: string | null;
  observaciones: string | null;
  pdfUrl: string | null;
  fuenteUrl: string | null;
  /** Video que enlaza el acta oficial: el clip de la votación o, en algunos años, la sesión en el segundo justo. */
  videoUrl: string | null;
  videoSesion: VotacionVideoSesion | null;
  bloques: VotacionBloque[];
  expedientes: VotacionExpediente[];
  /** Tramo del Diario de Sesiones en que se debatió (ver VotacionDebate). */
  debate: VotacionDebate;
  /** Las votaciones de su `grupo` (esta incluida), en orden; vacío sin grupo. */
  grupoVotaciones: VotacionResumen[];
}

/** Cómo se cruzó la votación con los temas del diario (lo calcula pipeline/sqlite_build/debate.py → votacion_temas). */
export type CriterioDebate = 'orden_dia' | 'expediente' | 'apartamiento';

export interface VotacionDebate {
  /** La reunión de la votación tiene Diario de Sesiones procesado. */
  diario: boolean;
  /** null: no se pudo ubicar el debate dentro del diario (o no hay diario). */
  criterio: CriterioDebate | null;
  /** Temas del diario en que se debatió, en el orden de la sesión. Filtran `/intervenciones?votacionId=`. */
  temas: { id: string; numero: string | null; titulo: string | null; intervenciones: number }[];
  /** Suma de intervenciones de esos temas. */
  intervenciones: number;
}

export interface VotoDeVotacion {
  /** null en renglones del acta que no pudieron identificarse. */
  persona: PersonaRef | null;
  bloque: BloqueRef | null;
  distrito: DistritoRef | null;
  valor: ValorVoto;
  nombreImpreso: string | null;
  bloqueImpreso: string | null;
  /** De dónde sale `bloque` (el bloque efectivo): padrón oficial o lo impreso en el acta. */
  bloqueFuente: BloqueFuente | null;
  /** Id del bloque según el acta y según el padrón, cuando se conocen. */
  bloqueImpresoId: string | null;
  bloquePadronId: string | null;
  /** Los mismos dos bloques, resueltos (incluye los que el catálogo oculta por esBasura). `bloqueImpreso` es el texto del acta. */
  bloqueImpresoRef: BloqueRef | null;
  bloquePadronRef: BloqueRef | null;
  /** Misma regla que VotoDePersona.disidente. */
  disidente: boolean | null;
}

// ── Reuniones ───────────────────────────────────────────────────────────────

export interface ReunionResumen {
  id: string;
  periodo: number;
  reunionNo: number;
  sesionNo: number | null;
  tipo: string;
  camara: CuerpoReunion;
  inicio: ISODateTime;
  fin: ISODateTime | null;
  votaciones: number;
  intervenciones: number;
}

export interface ReunionStats {
  reunionId: string | null;
  periodo: number;
  reunionNo: number;
  fecha: ISODate;
  votaciones: number;
  votacionesNominales: number;
  presentesMin: number | null;
  presentesMax: number | null;
  presentesMediana: number | null;
  ausentesMediana: number | null;
  primeraVotacion: ISODateTime | null;
  ultimaVotacion: ISODateTime | null;
  duracionMin: number | null;
  /** Alguna votación nominal de ese día quedó registrada sin quórum. */
  sinQuorum: boolean;
  votacionesSinQuorum: number;
}

export interface DiarioInfo {
  id: string;
  fuentePdf: string;
  fecha: ISODate | null;
  tipo: string | null;
  tipoImpreso: string | null;
  paginas: number | null;
  turnos: number | null;
  presentes: number | null;
  ausentes: number | null;
  /** "Versión taquigráfica provisoria": se publica antes del diario definitivo; sin sumario, temas desde sus secciones. */
  provisoria: boolean;
  /** URL oficial del PDF en www3.hcdn.gob.ar (carpeta del período parlamentario de la fecha del archivo). */
  fuenteUrl: string | null;
}

export interface TemaResumen {
  id: string;
  orden: number;
  numero: string | null;
  nivel: number | null;
  titulo: string | null;
  pagina: number | null;
  ordenDia: string | null;
  expedientes: { expediente: string; proyectoId: string | null }[];
  intervenciones: number;
  /** `orden` de la primera intervención del tema (1..n en la reunión): ubica su página en la transcripción. */
  primeraIntervencion: number | null;
  /** Votaciones de la reunión cuyo debate es este tema (misma regla que VotacionDebate). */
  votaciones: number[];
}

/** Una transmisión de la sesión en el canal oficial; las de más de ~12 h quedan en partes. */
export interface ReunionVideo {
  videoId: string;
  url: string;
  /** 1, 2… por hora de inicio (puede no coincidir con el título si una parte no se transmitió en el canal). */
  parte: number;
  titulo: string;
  duracion: number;
}

export interface ReunionDetalle extends ReunionResumen {
  /** Presentes por votación nominal (null si no hubo votaciones). */
  stats: ReunionStats | null;
  listaVotaciones: VotacionResumen[];
  diario: DiarioInfo | null;
  temas: TemaResumen[];
  /** Nómina impresa en el diario, contada por estado. */
  asistenciaDiario: { estado: string; personas: number }[];
  /** Videos de la sesión en YouTube, en orden; vacío si no se transmitió en el canal. */
  videos: ReunionVideo[];
}

export interface AsistenciaDiarioFila {
  persona: PersonaRef | null;
  nombreImpreso: string;
  estado: string;
  categoriaImpresa: string | null;
}

export interface AsistenciaPersona {
  persona: PersonaRef;
  bloque: BloqueRef | null;
  distrito: DistritoRef | null;
  votaciones: number;
  presentes: number;
  ausentes: number;
  presencia: number;
}

// ── Intervenciones ──────────────────────────────────────────────────────────

export interface IntervencionResumen {
  id: string;
  reunionId: string | null;
  fecha: ISODate;
  orden: number;
  persona: PersonaRef | null;
  oradorImpreso: string;
  rol: RolOrador;
  bloque: BloqueRef | null;
  palabras: number;
  paginaInicio: number | null;
  paginaFin: number | null;
  temaId: string | null;
  tema: string | null;
  /** HTML seguro: texto escapado, única etiqueta <mark>. */
  snippet: string;
  /** Relevancia (mayor = mejor). null sin búsqueda. */
  rank: number | null;
  /** Texto plano completo: solo con `texto=1` (null si el Worker no tiene DB_TEXT). */
  texto?: string | null;
}

/** Un orador dentro de un conjunto de intervenciones (`GET /intervenciones/oradores`). */
export interface OradorResumen {
  persona: PersonaRef | null;
  /** Cómo lo nombra el diario (la primera vez que aparece). */
  oradorImpreso: string;
  rol: RolOrador;
  bloque: BloqueRef | null;
  turnos: number;
  palabras: number;
}

export interface IntervencionDetalle extends Omit<IntervencionResumen, 'snippet' | 'rank'> {
  /** Texto plano completo. null si el Worker no tiene DB_TEXT. */
  texto: string | null;
  acotaciones: number | null;
  distrito: DistritoRef | null;
  fuentePdf: string | null;
  /** URL oficial del PDF del diario (ver DiarioInfo.fuenteUrl). */
  fuenteUrl: string | null;
  expedientes: { expediente: string; proyectoId: string | null }[];
  anteriorId: string | null;
  siguienteId: string | null;
}

// ── Proyectos ───────────────────────────────────────────────────────────────

export interface ProyectoResumen {
  id: string;
  expediente: string;
  tipo: string;
  titulo: string;
  fecha: ISODate | null;
  camaraOrigen: Camara | null;
  autor: string | null;
  leyNumero: number | null;
  votaciones: number;
}

export interface ProyectoDetalle extends ProyectoResumen {
  expedienteSenado: string | null;
  publicacionId: string | null;
  leyes: {
    leyNumero: number;
    fechaSancion: ISODate | null;
    camaraSancionadora: string | null;
    primeraMediaSancion: ISODate | null;
    segundaMediaSancion: ISODate | null;
  }[];
  listaVotaciones: VotacionResumen[];
  /** Temas del diario que citan el expediente, en orden de sesión: aparece aunque no se haya votado. */
  tratamientos: ProyectoTratamiento[];
}

export interface ProyectoTratamiento {
  /** Fecha de la sesión (la del diario cuando la reunión no está en `reuniones`). */
  fecha: ISODate | null;
  /** null si el diario no se pudo vincular a una reunión. */
  reunion: { id: string; periodo: number; reunionNo: number; tipo: string | null } | null;
  tema: { id: string; numero: string | null; titulo: string | null; ordenDia: string | null; intervenciones: number };
  /** Votaciones cuyo debate es este tema (votacion_temas), en orden; vacío si no se votó ahí. */
  votaciones: number[];
}

// ── Analítica ───────────────────────────────────────────────────────────────

export interface ParSimilitud {
  a: string;
  b: string;
  comparables: number;
  coincidencias: number;
  indice: number;
}

/** Cómo se resolvió el tiempo en los endpoints que solo existen por año calendario. */
export interface AnioResuelto {
  /** Año efectivamente usado. */
  anio: number;
  /** Período pedido, o null si se pidió por año (o nada). */
  periodo: number | null;
  /** true si se pidió `periodo` y se respondió con el año calendario en que empieza. */
  periodoAproximado: boolean;
  /** Explicación para mostrar cuando periodoAproximado es true. */
  nota: string | null;
}

export interface SimilitudBloques extends AnioResuelto {
  minComparables: number;
  /** Con un solo `bloqueId`: ese bloque y todos los que tienen par con él. */
  bloques: (BloqueRef & { miembros: number })[];
  pares: ParSimilitud[];
}

/** Cómo votó un bloque en una votación donde tuvo posición mayoritaria. */
export interface VotoDeBloque {
  posicion: Exclude<PosicionBloque, 'EMPATE'>;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
}

/**
 * GET /analitica/similitud/bloques/votaciones: una votación comparable entre dos bloques. `a` y `b` van en el
 * orden pedido. El total de la lista es `comparables` del par en la matriz (y con `coinciden=true`, `coincidencias`).
 */
export interface VotacionDePar {
  votacion: VotacionResumen;
  a: VotoDeBloque;
  b: VotoDeBloque;
  coinciden: boolean;
}

export interface SimilitudPersonas extends AnioResuelto {
  minComparables: number;
  personas: (PersonaRef & { bloque: BloqueRef | null })[];
  pares: ParSimilitud[];
  totalPersonas: number;
  truncado: boolean;
}

export interface MapaPunto {
  persona: PersonaRef;
  bloque: BloqueRef | null;
  distrito: DistritoRef | null;
  x: number;
  y: number;
}

export interface Mapa extends AnioResuelto {
  varianzaExplicada: number | null;
  varianzaX: number | null;
  varianzaY: number | null;
  /** Bloques que orientan cada eje. */
  anclaX: string | null;
  anclaY: string | null;
  puntos: MapaPunto[];
}

export type MetricaRanking = 'presentismo' | 'lealtad' | 'intervenciones' | 'palabras' | 'ausencias' | 'rebeldias' | 'asistencia';

export interface RankingFila {
  posicion: number;
  persona: PersonaRef;
  bloque: BloqueRef | null;
  distrito: DistritoRef | null;
  valor: number | null;
  votacionesPosibles: number;
  ausentes: number;
  presentismo: number | null;
  lealtadBloque: number | null;
  rebeldias: number | null;
  intervenciones: number | null;
  palabras: number | null;
  sesionesPosibles: number | null;
  asistenciaSesiones: number | null;
}

export interface QuorumPunto {
  votacionId: number;
  reunionId: string | null;
  fechaHora: ISODateTime;
  presentes: number | null;
  ausentes: number | null;
  quorum: boolean | null;
}

export interface DiferenciaVoto {
  votacionId: number;
  fechaHora: ISODateTime;
  titulo: string;
  votoA: ValorVoto;
  votoB: ValorVoto;
}

export interface ParComparado {
  a: string;
  b: string;
  enComun: number;
  comparables: number;
  coincidencias: number;
  indice: number | null;
  diferenciasTotal: number;
  diferencias: DiferenciaVoto[];
}

export interface Comparacion {
  desde: ISODate | null;
  hasta: ISODate | null;
  personas: (PersonaRef & { votos: number })[];
  pares: ParComparado[];
}

export interface Banca {
  persona: PersonaRef;
  bloque: BloqueRef | null;
  distrito: DistritoRef | null;
  valor: ValorVoto | null;
}

export interface HemicicloBloque {
  bloque: BloqueRef | null;
  bancas: number;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
}

export interface Hemiciclo {
  fecha: ISODate;
  votacion: VotacionResumen | null;
  total: number;
  bancas: Banca[];
  bloques: HemicicloBloque[];
}

// ── Búsqueda ────────────────────────────────────────────────────────────────

export interface SearchResults {
  q: string;
  personas: PersonaResumen[];
  bloques: Bloque[];
  votaciones: VotacionResumen[];
  intervenciones: IntervencionResumen[];
  proyectos: ProyectoResumen[];
}
