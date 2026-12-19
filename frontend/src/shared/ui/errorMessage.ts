import { isApiError } from '@/shared/lib/api'

/** Mensaje legible para cualquier error (los de API ya vienen en castellano). */
export function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.message
  if (error instanceof Error && error.message) return error.message
  return 'Ocurrió un error inesperado.'
}
