import { SlidersHorizontal } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Drawer } from '@/shared/ui'

export interface FilterDrawerProps {
  /** Filtros activos que quedan adentro del panel: se cuentan en el botón. */
  activeCount: number
  onClear: () => void
  clearDisabled: boolean
  /** Controles, uno por renglón. */
  children: ReactNode
}

/** Botón "Filtros" con la cantidad activa y el panel inferior que abre. Para pantallas chicas. */
export function FilterDrawer({ activeCount, onClear, clearDisabled, children }: FilterDrawerProps) {
  const [open, setOpen] = useState(false)
  return (
    <Drawer
      side="bottom"
      open={open}
      onOpenChange={setOpen}
      title="Filtros"
      trigger={
        <Button leadingIcon={<SlidersHorizontal className="size-4" aria-hidden />}>
          Filtros{' '}
          {activeCount > 0 ? (
            <>
              <span className="sr-only">{`${activeCount} ${activeCount === 1 ? 'activo' : 'activos'}`}</span>
              <span aria-hidden className="num inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-2xs font-semibold text-accent-fg">
                {activeCount}
              </span>
            </>
          ) : null}
        </Button>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClear} disabled={clearDisabled}>
            Limpiar
          </Button>
          <Button variant="primary" onClick={() => setOpen(false)}>
            Ver resultados
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 px-5 py-4 *:w-full">{children}</div>
    </Drawer>
  )
}
