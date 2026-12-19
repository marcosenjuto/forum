import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = resolve(process.cwd(), '../api/src/contracts/api.ts')
const copy = resolve(process.cwd(), 'src/shared/api/contracts.ts')

describe('contrato de la API', () => {
  // Si el frontend se construye sin el repo de la API al lado (p. ej. en Pages), no hay contra qué comparar.
  it.skipIf(!existsSync(source))('la copia del frontend es idéntica byte a byte (si falla: npm run sync:contracts)', () => {
    expect(readFileSync(copy).equals(readFileSync(source))).toBe(true)
  })
})
