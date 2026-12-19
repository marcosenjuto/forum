import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Heatmap } from './Heatmap'
import { Hemiciclo, type HemicicloSeat } from './Hemiciclo'

/**
 * Verificación del SVG que realmente se emite (jsdom no pinta: el canvas del heatmap y el aspecto final
 * se revisan en el navegador). El ResizeObserver de prueba informa un contenedor de 800 × 400 px.
 */
const BLOQUES = [
  { key: 'A', n: 98, color: '#3d8fd1' },
  { key: 'B', n: 80, color: '#8a63c9' },
  { key: 'C', n: 50, color: '#b88c00' },
  { key: 'D', n: 29, color: '#d1443c' },
]
const SEATS: HemicicloSeat[] = BLOQUES.flatMap((b) =>
  Array.from({ length: b.n }, (_, i) => ({ id: `${b.key}-${i}`, label: `${b.key} ${i}`, group: b.key, color: b.color })),
)

describe('<Hemiciclo> (SVG emitido)', () => {
  it('dibuja 257 círculos visibles en varias filas, sin superposición y con cada bloque en una cuña', async () => {
    const { container } = render(<Hemiciclo seats={SEATS} ariaLabel="Composición" center={<span>257</span>} />)
    await screen.findByRole('img', { name: /Composición/ })
    const circles = [...container.querySelectorAll('svg[role="img"] circle')].map((el) => ({
      cx: Number(el.getAttribute('cx')),
      cy: Number(el.getAttribute('cy')),
      r: Number(el.getAttribute('r')),
      fill: el.getAttribute('fill'),
    }))
    expect(circles).toHaveLength(257)

    const r = circles[0]!.r
    expect(circles.every((c) => c.r === r)).toBe(true)
    expect(r).toBeGreaterThanOrEqual(5)

    // Centro del hemiciclo: mitad horizontal y borde inferior de las bancas.
    const cx0 = (Math.min(...circles.map((c) => c.cx)) + Math.max(...circles.map((c) => c.cx))) / 2
    const cy0 = Math.max(...circles.map((c) => c.cy))
    const polar = circles.map((c) => ({ ...c, radius: Math.hypot(c.cx - cx0, c.cy - cy0), angle: Math.atan2(cy0 - c.cy, c.cx - cx0) }))
    const filas = new Set(polar.map((p) => Math.round(p.radius)))
    expect(filas.size).toBeGreaterThanOrEqual(7)
    const radios = [...filas].sort((a, b) => a - b)
    expect(radios[0]! / radios[radios.length - 1]!).toBeLessThan(0.5)

    let min = Infinity
    for (let i = 0; i < circles.length; i++) {
      for (let j = i + 1; j < circles.length; j++) min = Math.min(min, Math.hypot(circles[i]!.cx - circles[j]!.cx, circles[i]!.cy - circles[j]!.cy))
    }
    expect(min).toBeGreaterThanOrEqual(2 * r)

    // Todo entra en el contenedor de 800 × 400.
    for (const c of circles) {
      expect(c.cx - c.r).toBeGreaterThanOrEqual(0)
      expect(c.cx + c.r).toBeLessThanOrEqual(800)
      expect(c.cy - c.r).toBeGreaterThanOrEqual(0)
      expect(c.cy + c.r).toBeLessThanOrEqual(400)
    }

    // Cuñas: los rangos angulares de bloques consecutivos apenas se tocan (a lo sumo dos pasos angulares de la fila interna).
    const rango = (color: string) => {
      const angles = polar.filter((p) => p.fill === color).map((p) => p.angle)
      return [Math.min(...angles), Math.max(...angles)] as const
    }
    for (let i = 1; i < BLOQUES.length; i++) {
      const izquierda = rango(BLOQUES[i - 1]!.color)
      const derecha = rango(BLOQUES[i]!.color)
      expect(derecha[1] - izquierda[0]).toBeLessThanOrEqual(0.3)
      expect(derecha[0]).toBeLessThan(izquierda[0])
    }
    expect(screen.getByText('257')).toBeInTheDocument()
  })
})

describe('<Heatmap> (SVG y leyenda emitidos)', () => {
  const rows = ['UxP', 'LLA', 'PRO', 'UCR'].map((label, id) => ({ id, label }))
  const values = [
    [1, 0.31, 0.38, 0.55],
    [0.31, 1, 0.86, 0.6],
    [0.38, 0.86, 1, 0.72],
    [0.55, 0.6, 0.72, 1],
  ]
  const pct = (v: number) => `${Math.round(v * 100)}%`

  it('escribe el valor en cada celda fuera de la diagonal, con texto claro u oscuro según el fondo', async () => {
    const { container } = render(
      <Heatmap rows={rows} values={values} valueFormat={pct} ariaLabel="Similitud" scaleLabels={{ low: 'menos parecidos', high: 'más parecidos' }} />,
    )
    await screen.findByRole('group', { name: /Similitud/ })
    const texts = [...container.querySelectorAll('text[data-heat-value]')]
    expect(texts).toHaveLength(12)
    expect(texts.map((t) => t.textContent)).not.toContain('100%')
    const fillOf = (value: string) => texts.find((t) => t.textContent === value)?.getAttribute('fill')
    // Escala clara → oscura: el mínimo lleva texto oscuro y el máximo texto claro.
    expect(fillOf('31%')).toBe('rgb(0 0 0)')
    expect(fillOf('86%')).toBe('rgb(255 255 255)')
  })

  it('la leyenda muestra el rango real de los datos (sin la diagonal) y la dirección de la escala', async () => {
    const { container } = render(
      <Heatmap rows={rows} values={values} valueFormat={pct} ariaLabel="Similitud" scaleLabels={{ low: 'menos parecidos', high: 'más parecidos' }} />,
    )
    await screen.findByRole('group', { name: /Similitud/ })
    const legend = container.querySelector('[data-heat-legend]')
    expect(legend).not.toBeNull()
    expect(legend).toHaveTextContent('mín. 31%')
    expect(legend).toHaveTextContent('máx. 86%')
    expect(legend).toHaveTextContent('menos parecidos')
    expect(legend).toHaveTextContent('más parecidos →')
    expect(legend).toHaveTextContent('Diagonal')
  })

  it('con celdas chicas no escribe valores', async () => {
    const n = 60
    const big = Array.from({ length: n }, (_, i) => ({ id: i, label: `D${i}` }))
    const matrix = big.map((_, i) => big.map((__, j) => (i === j ? 1 : ((i * 7 + j * 3) % 10) / 10)))
    const { container } = render(<Heatmap rows={big} values={matrix} ariaLabel="Grande" />)
    await screen.findByRole('group', { name: /Grande/ })
    expect(container.querySelectorAll('text[data-heat-value]')).toHaveLength(0)
  })
})
