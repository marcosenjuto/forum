import { describe, expect, it } from 'vitest'
import { displayTitle, isAllCaps } from './titles'

describe('displayTitle', () => {
  it('pasa a mayúscula inicial de oración y conserva O.D., números y expedientes', () => {
    expect(displayTitle('O.D. 67 - LEY 27.551, DE ALQUILERES. DICTAMEN DE MAYORIA. VOT. EN GRAL.')).toBe('O.D. 67 - Ley 27.551, de alquileres. Dictamen de mayoria. Vot. en gral.')
    expect(displayTitle('EXPTE. 6237-D-2024. VOT. EN GRAL. Y PART.')).toBe('Expte. 6237-D-2024. Vot. en gral. y part.')
    expect(displayTitle('2756-D-2022 LEY DE PROTECCIÓN INTEGRAL DE LAS MUJERES.')).toBe('2756-D-2022 Ley de protección integral de las mujeres.')
  })

  it('conserva números romanos y cierra la oración después de ellos', () => {
    expect(displayTitle('O.D. 8 - MEDIDAS FISCALES. TITULO VI. REGIMEN SIMPLIFICADO. ARTS. 92 AL 105.')).toBe('O.D. 8 - Medidas fiscales. Titulo VI. Regimen simplificado. Arts. 92 al 105.')
    expect(displayTitle('BASES Y PUNTOS DE PARTIDA. TÍTULO II, CAP. I ART. 5 INCISO B.')).toBe('Bases y puntos de partida. Título II, cap. I art. 5 inciso B.')
  })

  it('conserva siglas conocidas y palabras sin vocales', () => {
    expect(displayTitle('O.D. 853 - PROGRAMA "COMPRA SIN IVA". CREACION. ART. 8.')).toBe('O.D. 853 - Programa "compra sin IVA". Creacion. Art. 8.')
    expect(displayTitle('DEROGACIÓN DEL DNU 70/2023 DEL PEN')).toBe('Derogación del DNU 70/2023 del PEN')
    expect(displayTitle('INSISTENCIA PROYECTO DE LEY 27.795.')).toBe('Insistencia proyecto de Ley 27.795.')
    expect(displayTitle('ACTIVIDADES DE ELAB., ALMACENAJE Y MEZCLA.')).toBe('Actividades de elab., almacenaje y mezcla.')
  })

  it('reconoce el nombre que sigue a un tratamiento', () => {
    expect(displayTitle('APARTAMIENTO DE REGLAMENTO SOLICITADO POR LA DIP. DEL PLA, ROMINA.')).toBe('Apartamiento de reglamento solicitado por la dip. del Pla, Romina.')
    expect(displayTitle('MOCIÓN DE EMPLAZAMIENTO SOLICITADA POR EL DIP. KIRCHNER, MÁXIMO.')).toBe('Moción de emplazamiento solicitada por el dip. Kirchner, Máximo.')
    expect(displayTitle('APARTAMIENTO DE REGLAMENTO SOLICITADO POR EL DIP. GOLLAN.')).toBe('Apartamiento de reglamento solicitado por el dip. Gollan.')
    expect(displayTitle('HOMENAJE A LA DIPUTADA NACIONAL MARGARITA STOLBIZER Y A OTROS, QUIENES IMPULSARON UNA DENUNCIA')).toBe(
      'Homenaje a la diputada nacional Margarita Stolbizer y a otros, quienes impulsaron una denuncia',
    )
  })

  it('reconoce lugares e instituciones de una lista corta', () => {
    expect(displayTitle('PREDIO UBICADO EN LA CIUDAD AUTONOMA DE BUENOS AIRES, REPUBLICA ARGENTINA.')).toBe('Predio ubicado en la Ciudad Autonoma de Buenos Aires, Republica Argentina.')
    expect(displayTitle('ACEPTACION DE MODIFICACIONES INTRODUCIDAS POR EL SENADO.')).toBe('Aceptacion de modificaciones introducidas por el Senado.')
  })

  it('no toca los títulos que ya vienen en mayúsculas y minúsculas', () => {
    for (const titulo of [
      'Exp. 5839-D-05 - Orden del Día 1809 - Votación en General.',
      'O.D. 304 - Régimen de Regularización Dominial para la Integración Socio Urbana. VOT. EN GRAL. Y PART.',
      'Elección de la Sra. Diputada VACA NARVAJA Patricia, como Vicepresidenta Primera de la H.C.D.N.',
    ]) {
      expect(displayTitle(titulo)).toBe(titulo)
    }
  })

  it('tolera vacíos', () => {
    expect(displayTitle(null)).toBe('')
    expect(displayTitle(undefined)).toBe('')
    expect(displayTitle('PRO')).toBe('PRO')
  })
})

describe('isAllCaps', () => {
  it('distingue mayúsculas sostenidas de texto mixto', () => {
    expect(isAllCaps('LEY DE PRESUPUESTO 2024')).toBe(true)
    expect(isAllCaps('Ley de Presupuesto 2024')).toBe(false)
    expect(isAllCaps('O.D.')).toBe(false)
  })
})
