/**
 * Datos mínimos y coherentes para las pruebas de integración. Se escriben como
 * CSV con el formato de forum-data/normalized y se pasan por el constructor
 * real (pipeline/sqlite_build), así las pruebas ejercitan el mismo esquema,
 * columnas derivadas e índices FTS que producción.
 */
export const FIXTURES: Record<string, string> = {
  distritos: `distrito_id,nombre,bancas
AR-B,Buenos Aires,70
AR-C,Ciudad Autónoma de Buenos Aires,25`,
  periodos: `periodo_id,numero,tipo,apertura,inicio,fin
HCDN141O,141,ordinario,2023-03-01,2023-03-01,2023-11-30
HCDN142O,142,ordinario,2024-03-01,2024-03-01,2024-11-30`,
  bloques: `bloque_id,nombre,clave,es_basura,familia
azul,PARTIDO AZUL,PARTIDO AZUL,false,centro
rojo,UNIÓN ROJA,UNION ROJA,false,
verde,VERDES,VERDES,false,
ruido,AZUL ROJA 12,AZUL ROJA 12,true,`,
  bloque_alias: `alias,bloque_id,origen
P. Azul,azul,votaciones`,
  personas: `persona_id,apellido,nombre,nombre_completo,nombre_clave,genero,origen
P1,GARCÍA,ANA,"GARCÍA, ANA",GARCIA ANA,F,OFICIAL
P2,LÓPEZ,JUAN,"LÓPEZ, JUAN",LOPEZ JUAN,M,OFICIAL
P3,MÜLLER,EVA,"MÜLLER, EVA",MULLER EVA,F,OFICIAL
DER-1,PÉREZ,LUIS,"PÉREZ, LUIS",PEREZ LUIS,M,DERIVADA`,
  persona_id_alias: `persona_id_alias,persona_id,foto_code,justificacion
OLD-1,P1,A0001,Mismo código de foto en ambos tramos`,
  persona_codigos: `persona_id,foto_code
P1,A0001`,
  persona_fichas: `persona_id,slug,profesion,nacimiento,email,fecha_snapshot
P1,agarcia,docente,1980-02-03,agarcia@example.org,2024-09-01
P3,emuller,,,,2024-09-01`,
  persona_comisiones: `persona_id,orden,comision,comision_id,cargo
P1,1,EDUCACION,C1,Presidencia
P1,2,BICAMERAL DE PRUEBA (LEY 1),,Vocal`,
  persona_redes: `persona_id,red,usuario,wikidata_id,fecha_snapshot
P1,youtube,@inventada,Q1,2024-09-01
P1,instagram,cuenta.inventada,Q1,2024-09-01
P1,x,cuenta_inventada,Q1,2024-09-01
P3,youtube,UCaaaaaaaaaaaaaaaaaaaaaa,Q3,2024-09-01`,
  mandatos: `mandato_id,persona_id,distrito_id,inicio,fin,juramento,cese,desde,hasta
M1,P1,AR-B,2023-12-10,2027-12-09,2023-12-07,,2023-12-10,2027-12-09
M2,P2,AR-C,2021-12-10,2025-12-09,,,2021-12-10,2025-12-09
M3,P3,AR-B,2023-12-10,2027-12-09,,,2023-12-10,2027-12-09`,
  mandatos_derivados: `mandato_derivado_id,persona_id,distrito_id,primera_votacion,ultima_votacion,votaciones,cobertura_oficial
DER-1-20230601,DER-1,AR-C,2023-06-01,2023-06-01,1,ninguna`,
  membresias_bloque: `persona_id,bloque_id,inicio,fin,mandato_id
P1,azul,2023-12-10,2027-12-09,M1
P2,rojo,2021-12-10,2025-12-09,M2
P3,azul,2023-12-10,2027-12-09,M3`,
  interbloques: `interbloque_id,nombre,presidente,cantidad_declarada,fecha_snapshot,es_snapshot
ib-1,INTERBLOQUE UNO,"GARCIA, ANA",2,2024-09-01,true`,
  membresias_interbloque: `interbloque_id,persona_id,bloque_id,nombre_fuente,fecha_snapshot,es_snapshot
ib-1,P1,azul,"GARCÍA, ANA",2024-09-01,true`,
  reuniones: `reunion_id,periodo,reunion_no,sesion_no,tipo,camara,inicio,fin
R1,142,1,1,Especial,DIPUTADOS,2024-04-10T10:00:00,2024-04-10T20:00:00
R2,141,5,,Ordinaria,DIPUTADOS,2023-06-01T10:00:00,`,
  proyectos: `proyecto_id,expediente,tipo,titulo,fecha,camara_origen,expediente_senado,publicacion_id,autor
HCDN000001,0001-D-2024,LEY,Ley de financiamiento de la educación universitaria,2024-03-05,DIPUTADOS,,,"GARCIA, ANA"
HCDN000002,0002-D-2024,RESOLUCION,Declarar de interés el día del árbol,2024-03-06,DIPUTADOS,,,"LOPEZ, JUAN"`,
  leyes: `ley_numero,proyecto_id,expediente,fecha_sancion,camara_sancionadora,primera_media_sancion,segunda_media_sancion
27999,HCDN000001,0001-D-2024,2024-09-01,SENADO,2024-04-10,`,
  votaciones: `votacion_id,periodo,reunion_no,sesion_no,numero,reunion_id,fecha_hora,anio,titulo,tipo,resultado,tipo_mayoria,base_mayoria,presidente_nombre,presidente_persona_id,afirmativos,negativos,abstenciones,ausentes,sin_votar,presentes,quorum,margen,orden_dia,observaciones,detalle,n_expedientes,pdf_url,fuente_url,video_url,fase,parte,grupo
100,142,1,1,1,R1,2024-04-10T15:00:00,2024,Ley de financiamiento de la educación universitaria - en general,NOMINAL,AFIRMATIVO,Más de la mitad,Votos Emitidos,"LÓPEZ, Juan",P2,2,1,0,1,0,3,true,1,OD 1,,,1,https://example.org/100.pdf,https://example.org/100,,GENERAL,,
101,142,1,1,2,R1,2024-04-10T16:00:00,2024,Presupuesto - artículo 3,NOMINAL,NEGATIVO,Dos tercios,,,,1,2,0,0,0,3,true,-1,,,,0,,,,PARTICULAR,Artículo 3,
90,141,5,,1,R2,2023-06-01T12:00:00,2023,Moción de orden,SIGNOS,AFIRMATIVO,,,,,,,,,,,,,,,,0,,,,MOCION,,
91,141,5,,2,R2,2023-06-01T13:00:00,2023,Régimen de promoción del árbol nativo,NOMINAL,AFIRMATIVO,,,,,2,0,0,0,0,2,true,2,,,,0,,,,OTRA,,141-5-Tbf82fec710
92,141,5,,3,R2,2023-06-01T14:00:00,2023,Régimen de promoción del árbol nativo - artículo 2,SIGNOS,AFIRMATIVO,,,,,,,,,,,,,,,,0,,,,PARTICULAR,Artículo 2,141-5-Tbf82fec710
80,140,9,,1,,2022-05-04T18:00:00,2022,Sesión sin número suficiente,NOMINAL,NEGATIVO,,,,,0,0,0,0,0,0,false,0,,,,0,,,,OTRA,,`,
  votos: `votacion_id,orden,persona_id,bloque_id,distrito_id,valor,nombre_impreso,bloque_impreso,foto_code,match_metodo,es_placeholder,bloque_padron_id,bloque_id_impreso,bloque_fuente
100,1,P1,azul,AR-B,AFIRMATIVO,"GARCÍA, Ana",P. Azul,,exact,false,azul,ruido,PADRON
100,2,P2,rojo,AR-C,NEGATIVO,"LÓPEZ, Juan",U. Roja,,exact,false,
100,3,P3,azul,AR-B,AFIRMATIVO,"MÜLLER, Eva",P. Azul,,exact,false,
100,4,,,,AUSENTE,"ILEGIBLE, X",,,placeholder,true,
101,1,P1,azul,AR-B,AFIRMATIVO,"GARCÍA, Ana",P. Azul,,exact,false,
101,2,P2,rojo,AR-C,NEGATIVO,"LÓPEZ, Juan",U. Roja,,exact,false,
101,3,P3,azul,AR-B,NEGATIVO,"MÜLLER, Eva",P. Azul,,exact,false,
91,1,DER-1,rojo,AR-C,AFIRMATIVO,"PÉREZ, Luis",U. Roja,,derivada,false,
91,2,P2,rojo,AR-C,AFIRMATIVO,"LÓPEZ, Juan",U. Roja,,exact,false,`,
  votacion_expedientes: `votacion_id,expediente,proyecto_id,fuente
100,0001-D-2024,HCDN000001,titulo
101,9999-D-2099,,titulo`,
  reunion_videos: `video_id,reunion_id,parte,titulo,inicio_utc,duracion
vidR1b,R1,2,SESIÓN ESPECIAL - 2da. Parte,2024-04-10T23:00:00Z,7200
vidR1a,R1,1,SESIÓN ESPECIAL - 1ra. Parte,2024-04-10T12:55:00Z,36000
vidSola,,,EUROLAT,2024-04-11T12:00:00Z,3600`,
  votacion_videos: `votacion_id,video_id,segundo,origen
100,vidR1a,7200,CALCULADO
101,vidR1a,10500,OFICIAL`,
  diarios: `diario_id,fuente_pdf,sha256,fecha,periodo,reunion_no,tipo,tipo_impreso,reunion_id,reunion_match,paginas,quorum_inicial_n,turnos,presentes_n,ausentes_n,provisoria,fuente_url
R1,diario_1.pdf,abc,2024-04-10,142,1,sesión,1ª SESIÓN ESPECIAL,R1,exact,10,,3,3,0,false,https://www3.hcdn.gob.ar/dependencias/dtaquigrafos/diarios/periodo-142/diario_1.pdf`,
  temas: `tema_id,fuente_pdf,reunion_id,orden,numero,nivel,titulo,pagina,expedientes,orden_dia
R1-T001,diario_1.pdf,R1,1,1,1,Financiamiento universitario,2,0001-D-2024,OD 1`,
  tema_expedientes: `tema_id,expediente,proyecto_id
R1-T001,0001-D-2024,HCDN000001`,
  asistencia: `reunion_id,fuente_pdf,persona_id,nombre_impreso,estado,categoria_impresa,match_metodo,match_candidatos
R1,diario_1.pdf,P1,"GARCÍA, Ana",PRESENTE,DIPUTADOS PRESENTES,exact,
R1,diario_1.pdf,P2,"LÓPEZ, Juan",LICENCIA,"AUSENTE, CON LICENCIA",exact,
R1,diario_1.pdf,,"FANTASMA, Nadie",PRESENTE,DIPUTADOS PRESENTES,,`,
  intervenciones: `intervencion_id,reunion_id,fuente_pdf,fecha,orden,persona_id,orador_impreso,rol,distrito_id,texto,pagina_inicio,pagina_fin,palabras,acotaciones,tema_id,tema_metodo,match_metodo,match_candidatos
R1-00001,R1,diario_1.pdf,2024-04-10,1,P1,Sra. García,DIPUTADO,AR-B,"Señor presidente: la educación pública <b>merece</b> financiamiento.
Pido que se verifique el quórum.",2,2,12,0,R1-T001,seccion,exact,
R1-00002,R1,diario_1.pdf,2024-04-10,2,P2,Sr. López,DIPUTADO,AR-C,No acompañamos el presupuesto universitario.,2,3,5,1,R1-T001,seccion,exact,
R1-00003,R1,diario_1.pdf,2024-04-10,3,,Sr. Presidente (X),PRESIDENTE,,Se va a votar.,3,3,4,0,,,,`,
  persona_stats_anual: `persona_id,anio,bloque_id,distrito_id,votaciones_posibles,afirmativos,negativos,abstenciones,ausentes,sin_votar,presentismo,votos_evaluables,lealtad_bloque,rebeldias,intervenciones,palabras,sesiones_posibles,sesiones_presente,asistencia_sesiones
P1,2024,azul,AR-B,2,2,0,0,0,0,1.0,2,0.5,1,1,12,4,3,0.75
P2,2024,rojo,AR-C,2,0,2,0,0,0,1.0,2,1.0,0,1,5,4,1,0.25
P3,2024,azul,AR-B,2,1,1,0,0,0,0.9,2,1.0,0,,
P2,2023,rojo,AR-C,1,1,0,0,0,0,1.0,1,1.0,0,,
DER-1,2023,rojo,AR-C,1,1,0,0,0,0,1.0,1,1.0,0,,`,
  persona_stats_periodo: `persona_id,periodo,bloque_id,distrito_id,votaciones_posibles,afirmativos,negativos,abstenciones,ausentes,sin_votar,presentismo,votos_evaluables,lealtad_bloque,rebeldias,intervenciones,palabras
P1,142,azul,AR-B,2,2,0,0,0,0,1.0,2,0.5,1,1,12
P2,142,rojo,AR-C,2,0,2,0,0,0,0.8,2,1.0,0,1,5`,
  persona_coords_anual: `anio,personas,votaciones,varianza_x,varianza_y,ancla_x,ancla_y
2024,3,2,0.6,0.1,azul,rojo`,
  bloque_stats_anual: `bloque_id,anio,miembros,votaciones,votaciones_divididas,cohesion_rice_media,cohesion_rice_media_total,acuerdo_3_medio,presentismo,votaciones_con_posicion,tasa_exito
azul,2024,2,2,1,0.5,0.5,0.6,1.0,2,0.5
rojo,2024,1,2,0,1.0,1.0,1.0,1.0,2,0.5
rojo,2023,2,1,0,1.0,1.0,1.0,1.0,1,1.0`,
  cohesion_bloque_votacion: `votacion_id,bloque_id,afirmativos,negativos,abstenciones,ausentes,sin_votar,votantes,posicion_mayoritaria,rice,acuerdo_3
100,azul,2,0,0,0,0,2,AFIRMATIVO,1.0,1.0
100,rojo,0,1,0,0,0,1,NEGATIVO,1.0,1.0
101,azul,1,1,0,0,0,2,,0.0,0.5
101,rojo,0,1,0,0,0,1,NEGATIVO,1.0,1.0
91,rojo,2,0,0,0,0,2,AFIRMATIVO,1.0,1.0`,
  gobiernos: `gobierno_id,presidencia,desde,hasta,bloque_id
viejo-2019,Presidencia Roja,2019-12-10,2023-12-09,rojo
nuevo-2023,Presidencia Azul,2023-12-10,2024-04-09,verde
nuevo-2023,Presidencia Azul,2024-04-10,,azul`,
  votacion_dinamica: `votacion_id,fecha,tipo,gobierno_id,linea_gobierno,oposicion_bloque_id,posicion_oposicion,terceros_con_gobierno,terceros_contra_gobierno,disidencia,votos_para_cambiar,ausencias_alcanzaban
100,2024-04-10,GOBIERNO_VS_OPOSICION,nuevo-2023,AFIRMATIVO,rojo,NEGATIVO,3,1,0.0,1,true
101,2024-04-10,SIN_ALINEAMIENTO,nuevo-2023,,rojo,NEGATIVO,,,0.0,,`,
  bloque_apoyo_anual: `bloque_id,anio,gobierno_id,alcance,votaciones,con,contra,abstenciones,ausentes,evaluables,decisivas
azul,2023,viejo-2019,TODAS,4,0,5,1,2,2,1
azul,2024,nuevo-2023,FONDO,1,2,0,0,0,1,1
azul,2024,nuevo-2023,TODAS,1,2,0,0,0,1,1
rojo,2023,nuevo-2023,TODAS,1,0,2,0,0,1,0
rojo,2023,viejo-2019,FONDO,3,6,0,0,0,2,2
rojo,2023,viejo-2019,TODAS,4,7,0,0,1,2,2
rojo,2024,nuevo-2023,FONDO,1,0,1,0,0,1,0
rojo,2024,nuevo-2023,TODAS,2,0,1,0,1,1,0
ruido,2024,nuevo-2023,TODAS,2,1,1,0,0,1,0
verde,2023,nuevo-2023,TODAS,1,3,0,0,0,1,1
verde,2024,nuevo-2023,TODAS,2,6,0,0,0,2,1`,
  similitud_personas: `anio,persona_a,persona_b,comparables,coincidencias,indice
2024,P1,P2,2,0,0.0
2024,P1,P3,2,1,0.5
2024,P2,P3,2,1,0.5`,
  similitud_bloques: `anio,bloque_a,bloque_b,comparables,coincidencias,indice
2024,azul,rojo,2,0,0.0`,
  persona_coords: `anio,persona_id,x,y,varianza_explicada
2024,P1,0.5,0.1,0.7
2024,P2,-0.5,0.2,0.7
2024,P3,0.3,-0.1,0.7`,
  reunion_stats: `periodo,reunion_no,reunion_id,fecha,votaciones,votaciones_nominales,presentes_min,presentes_max,presentes_mediana,ausentes_mediana,primera_votacion,ultima_votacion,duracion_min
142,1,R1,2024-04-10,2,2,3,3,3.0,0.5,2024-04-10T15:00:00,2024-04-10T16:00:00,60
141,5,R2,2023-06-01,2,1,2,2,2.0,0.0,2023-06-01T12:00:00,2023-06-01T13:00:00,60
140,9,,2022-05-04,1,1,0,0,0.0,0.0,2022-05-04T18:00:00,2022-05-04T18:00:00,0`,
  cobertura_anual: `anio,votaciones,votaciones_nominales,votos,personas,bloques,pct_identidad_oficial,pct_identidad_derivada,pct_sin_identidad,intervenciones
2023,2,1,2,2,1,50.0,50.0,0.0,
2024,2,2,7,3,2,85.7,0.0,14.3,3`,
};

export const CAVEATS = '# Advertencias\n\n- Antes de 2008 no hay padrón oficial.';
