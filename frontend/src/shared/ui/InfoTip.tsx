import { Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from './Popover'

export interface InfoTipProps {
  /** Nombre de lo que se explica, para el lector de pantalla ("Qué es el presentismo"). */
  label: string
  children: ReactNode
  className?: string
}

/** Ícono "i" que abre una explicación breve. Funciona con teclado y en pantallas táctiles (a diferencia de un tooltip). */
export function InfoTip({ label, children, className }: InfoTipProps) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full align-middle text-ink-subtle hover:text-ink ${className ?? ''}`}
        onClick={(event) => event.stopPropagation()}
      >
        <Info className="size-3.5" aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3 text-xs leading-relaxed font-normal tracking-normal text-ink-muted normal-case">{children}</PopoverContent>
    </Popover>
  )
}
