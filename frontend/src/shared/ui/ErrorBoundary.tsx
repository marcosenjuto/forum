import { Component, type ErrorInfo, type ReactNode } from 'react'
import { ErrorState } from './States'

export interface ErrorBoundaryProps {
  children: ReactNode
  /** Reemplaza el estado de error por defecto. */
  fallback?: (error: unknown, reset: () => void) => ReactNode
  /** Cambiar esta clave reinicia el boundary (por ejemplo, al cambiar de ruta). */
  resetKey?: string | number
  title?: string
}

interface State {
  error: unknown
  hasError: boolean
}

/** Aísla errores de render de un subárbol (un gráfico, una tarjeta) para que no tiren abajo la página. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  override state: State = { error: null, hasError: false }

  static getDerivedStateFromError(error: unknown): State {
    return { error, hasError: true }
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[forum] Error de render', error, info.componentStack)
  }

  override componentDidUpdate(prev: ErrorBoundaryProps): void {
    if (this.state.hasError && prev.resetKey !== this.props.resetKey) this.reset()
  }

  reset = (): void => {
    this.setState({ error: null, hasError: false })
  }

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children
    if (this.props.fallback) return this.props.fallback(this.state.error, this.reset)
    return <ErrorState title={this.props.title ?? 'Algo salió mal al mostrar esta sección'} error={this.state.error} onRetry={this.reset} />
  }
}
