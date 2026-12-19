import { useNavigation } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'

/** Barra fina de progreso mientras se descarga el código de la ruta siguiente (las rutas son lazy). */
export function NavigationProgress() {
  const navigation = useNavigation()
  const busy = navigation.state !== 'idle'
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden">
      <div
        className={cn(
          'h-full origin-left bg-accent transition-[transform,opacity] ease-out',
          busy ? 'scale-x-90 opacity-100 duration-[1200ms]' : 'scale-x-0 opacity-0 duration-0',
        )}
      />
    </div>
  )
}
