import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

interface OverlayProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  /** Texto para lectores de pantalla y subtítulo visible. */
  description?: ReactNode
  hideHeader?: boolean
  children: ReactNode
  footer?: ReactNode
}

const overlayClass = 'fixed inset-0 z-40 animate-fade-in bg-scrim'

function Header({ title, description, hidden }: { title: ReactNode; description?: ReactNode; hidden?: boolean }) {
  return (
    <div className={cn(hidden ? 'sr-only' : 'flex items-start gap-3 border-b border-line px-5 py-4')}>
      <div className="min-w-0 flex-1">
        <RadixDialog.Title className="font-serif text-xl font-semibold text-ink">{title}</RadixDialog.Title>
        {description ? (
          <RadixDialog.Description className="mt-0.5 text-sm text-ink-muted">{description}</RadixDialog.Description>
        ) : null}
      </div>
      <RadixDialog.Close
        aria-label="Cerrar"
        className="-mr-2 -mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <X className="size-4" aria-hidden />
      </RadixDialog.Close>
    </div>
  )
}

export interface DialogProps extends OverlayProps {
  size?: 'sm' | 'md' | 'lg'
}

const DIALOG_SIZES = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' } as const

export function Dialog({ open, onOpenChange, title, description, hideHeader, children, footer, size = 'md' }: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={overlayClass} />
        <RadixDialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn(
            'fixed top-[12vh] left-1/2 z-50 flex max-h-[76vh] w-[calc(100vw-1.5rem)] -translate-x-1/2 animate-fade-in flex-col',
            'overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-lg',
            DIALOG_SIZES[size],
          )}
        >
          <Header title={title} description={description} hidden={hideHeader} />
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {footer ? <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

export interface DrawerProps extends OverlayProps {
  side?: 'left' | 'right' | 'bottom'
  /** Botón que lo abre: recibe `aria-expanded` y `aria-controls`, y el foco al cerrar. */
  trigger?: ReactElement
}

const DRAWER_SIDES = {
  left: 'inset-y-0 left-0 h-dvh w-[min(22rem,88vw)] animate-slide-in-left border-r',
  right: 'inset-y-0 right-0 h-dvh w-[min(26rem,92vw)] animate-slide-in-right border-l',
  bottom: 'inset-x-0 bottom-0 max-h-[85dvh] animate-slide-in-bottom rounded-t-xl border-t',
} as const

export function Drawer({ open, onOpenChange, title, description, hideHeader, children, footer, side = 'right', trigger }: DrawerProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger> : null}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className={overlayClass} />
        <RadixDialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn('fixed z-50 flex flex-col border-line bg-surface text-ink shadow-lg', DRAWER_SIDES[side])}
        >
          <Header title={title} description={description} hidden={hideHeader} />
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          {footer ? <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div> : null}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
