import { describe, expect, it } from 'vitest'
import { blocName, blocShort, comisionName, personName, titleCaseEs, upperFirst } from './names'

describe('personName', () => {
  it.each([
    ['STOLBIZER, MARGARITA', 'Stolbizer, Margarita'],
    ['AGOST CARREÑO, OSCAR', 'Agost Carreño, Oscar'],
    ['DE MENDIETA, MERCEDES', 'De Mendieta, Mercedes'],
    ['ACEVEDO, MARÍA DE LOS ÁNGELES', 'Acevedo, María de los Ángeles'],
    ['FERNÁNDEZ DE KIRCHNER, CRISTINA E.', 'Fernández de Kirchner, Cristina E.'],
    ['DEL CAÑO, NICOLÁS', 'Del Caño, Nicolás'],
    ['DE LA SOTA, JOSÉ MANUEL', 'De la Sota, José Manuel'],
    ["O'DONNELL, MARIO", "O'Donnell, Mario"],
    ["D'ALESSANDRO, MARCOS", "D'Alessandro, Marcos"],
    ['MCALLISTER, JOHN', 'McAllister, John'],
    ['PÉREZ-GARCÍA, ANA', 'Pérez-García, Ana'],
    ['IGLESIAS, FERNANDO ADOLFO', 'Iglesias, Fernando Adolfo'],
    ['ÑANDÚ, ÁNGEL', 'Ñandú, Ángel'],
    ['GARCÍA, J. M.', 'García, J. M.'],
    ['VAN DER KOOY, EDUARDO', 'Van der Kooy, Eduardo'],
    ['MENEM, MARTIN', 'Menem, Martin'],
  ])('%s → %s', (input, expected) => {
    expect(personName(input)).toBe(expected)
  })

  it('no agrega ni quita letras ni acentos', () => {
    const input = 'ARRUA, ALBERTO'
    expect(personName(input).toLocaleUpperCase('es')).toBe(input)
  })

  it('deja intacto un nombre que ya viene con minúsculas y tolera vacíos', () => {
    expect(personName('Arrúa, Alberto')).toBe('Arrúa, Alberto')
    expect(personName('Sr. Jefe de Gabinete de Ministros')).toBe('Sr. Jefe de Gabinete de Ministros')
    expect(personName(null)).toBe('')
    expect(personName('  ')).toBe('')
  })
})

describe('blocName', () => {
  it.each([
    ['PRO', 'PRO'],
    ['UNION PRO', 'Union PRO'],
    ['UCR - UNIÓN CÍVICA RADICAL', 'UCR - Unión Cívica Radical'],
    ['UNIÓN POR LA PATRIA', 'Unión por la Patria'],
    ['LA LIBERTAD AVANZA', 'La Libertad Avanza'],
    ['FRENTE PARA LA VICTORIA - PJ', 'Frente para la Victoria - PJ'],
    ['PTS - FRENTE DE IZQUIERDA Y DE TRABAJADORES - UNIDAD', 'PTS - Frente de Izquierda y de Trabajadores - Unidad'],
    ['PARTIDO OBRERO EN EL FRENTE DE IZQUIERDA Y DE TRABAJADORES-UNIDAD', 'Partido Obrero en el Frente de Izquierda y de Trabajadores-Unidad'],
    ['MID - MOVIMIENTO DE INTEGRACIÓN Y DESARROLLO', 'MID - Movimiento de Integración y Desarrollo'],
    ['COALICION CIVICA - ARI - GEN - UPT', 'Coalicion Civica - ARI - GEN - UPT'],
    ['A.R.I', 'A.R.I'],
    ['IZQUIERDA SOCIALISTA FIT-UNIDAD', 'Izquierda Socialista FIT-Unidad'],
    ['FREPASO', 'FREPASO'],
    ['Peronista Federal', 'Peronista Federal'],
  ])('%s → %s', (input, expected) => {
    expect(blocName(input)).toBe(expected)
  })
})

describe('blocShort', () => {
  it('usa siglas conocidas, la sigla inicial o recorta', () => {
    expect(blocShort('UNIÓN POR LA PATRIA')).toBe('UxP')
    expect(blocShort('LA LIBERTAD AVANZA')).toBe('LLA')
    expect(blocShort('UCR - UNIÓN CÍVICA RADICAL')).toBe('UCR')
    expect(blocShort('PTS - FRENTE DE IZQUIERDA Y DE TRABAJADORES - UNIDAD')).toBe('PTS')
    expect(blocShort('PRO')).toBe('PRO')
    expect(blocShort('MOVIMIENTO POPULAR NEUQUINO', 12)).toBe('Movimiento…')
    expect(blocShort(null)).toBe('')
  })
})

describe('comisionName', () => {
  it.each([
    ['DE LAS PERSONAS MAYORES', 'De las Personas Mayores'],
    ['BICAMERAL PERMANENTE DE TRAMITE LEGISLATIVO - LEY 26122', 'Bicameral Permanente de Tramite Legislativo - Ley 26122'],
    ['BICAMERAL DE REFORMA DEL ESTADO (LEY 23696)', 'Bicameral de Reforma del Estado (Ley 23696)'],
    ['ACTIVIDADES DE SEGURIDAD INTERIOR - (Ley 24.059 y Sus Modificatorias)', 'Actividades de Seguridad Interior - (Ley 24.059 y Sus Modificatorias)'],
  ])('%s → %s', (input, expected) => {
    expect(comisionName(input)).toBe(expected)
  })
})

describe('upperFirst', () => {
  it('solo cambia la primera letra', () => {
    expect(upperFirst('técnico en RRHH')).toBe('Técnico en RRHH')
    expect(upperFirst('')).toBe('')
  })
})

describe('titleCaseEs', () => {
  it('sin keepSiglas trata las siglas como palabras', () => {
    expect(titleCaseEs('PRO')).toBe('Pro')
    expect(titleCaseEs('PRO', { keepSiglas: true })).toBe('PRO')
  })
})
