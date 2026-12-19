/**
 * Setup de los tests de UI (`*.test.tsx`).
 *
 * jsdom se instala acá en lugar de usar `environment: 'jsdom'` porque Vitest le da 60 s fijos a cada worker
 * para arrancar, y en discos lentos (Windows + antivirus) solo importar jsdom puede superar ese límite.
 * Los setup files no tienen ese tope. `populateGlobal` es la misma utilidad que usa el entorno oficial.
 */
import { JSDOM } from 'jsdom'
import { afterEach } from 'vitest'
import { populateGlobal } from 'vitest/runtime'

const dom = new JSDOM('<!doctype html><html lang="es-AR"><head></head><body></body></html>', {
  url: 'http://localhost:5173/',
  pretendToBeVisual: true,
})
populateGlobal(globalThis, dom.window, { bindFunctions: true })

/** jsdom no hace layout: se informa un tamaño fijo para que los gráficos dibujen. */
const SIZE = { width: 800, height: 400 }

class ResizeObserverStub implements ResizeObserver {
  private readonly callback: ResizeObserverCallback
  private active = true

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback
  }

  observe(target: Element): void {
    queueMicrotask(() => {
      if (!this.active) return
      const contentRect = { ...SIZE, x: 0, y: 0, top: 0, left: 0, bottom: SIZE.height, right: SIZE.width }
      this.callback([{ target, contentRect } as unknown as ResizeObserverEntry], this)
    })
  }

  unobserve(): void {}

  disconnect(): void {
    this.active = false
  }
}
globalThis.ResizeObserver = ResizeObserverStub

window.matchMedia = (query: string): MediaQueryList =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList
// jsdom no implementa canvas ni scroll: se anulan para que no ensucien la salida.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
window.scrollTo = () => {}
Element.prototype.scrollIntoView = () => {}

// Después de instalar el DOM: testing-library lo necesita al importarse.
await import('@testing-library/jest-dom/vitest')
const { cleanup } = await import('@testing-library/react')
afterEach(() => {
  cleanup()
})
