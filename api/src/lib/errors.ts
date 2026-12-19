const CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  500: 'INTERNAL_SERVER_ERROR',
  503: 'SERVICE_UNAVAILABLE',
};

/** Error con código HTTP y mensajes pensados para el cliente. */
export class HttpError extends Error {
  readonly messages: string[];

  constructor(
    readonly status: 400 | 404 | 405 | 500 | 503,
    message: string | string[],
  ) {
    const messages = Array.isArray(message) ? message : [message];
    super(messages.join('; '));
    this.messages = messages;
  }
}

export const notFound = (what: string) => new HttpError(404, `No existe ${what}`);

/** Cuerpo de error. Un error que no es HttpError nunca filtra su mensaje. */
export function errorBody(error: unknown, path: string) {
  const known = error instanceof HttpError;
  const statusCode = known ? error.status : 500;
  return {
    error: {
      statusCode,
      code: CODES[statusCode] ?? 'ERROR',
      message: known ? error.messages : ['Error interno del servidor'],
      path,
    },
  };
}
