import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/shared/theme/theme'
import { IconButton } from '@/shared/ui'

export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <IconButton
      label={dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
      aria-pressed={dark}
      onClick={toggle}
      icon={dark ? <Sun className="size-4.5" aria-hidden /> : <Moon className="size-4.5" aria-hidden />}
    />
  )
}
