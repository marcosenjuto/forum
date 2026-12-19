// Copia el contrato de la API al frontend, byte a byte. Uso: npm run sync:contracts
// `src/shared/api/contracts.test.ts` falla si la copia queda desactualizada.
import { copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('../../api/src/contracts/api.ts', import.meta.url))
const target = fileURLToPath(new URL('../src/shared/api/contracts.ts', import.meta.url))
copyFileSync(source, target)
console.log(`Contrato copiado:\n  ${source}\n  → ${target}`)
