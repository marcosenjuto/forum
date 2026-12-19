import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { ThemeProvider } from '@/shared/theme/theme'
import { ErrorBoundary, TooltipProvider } from '@/shared/ui'
import { queryClient } from './queryClient'
import { router } from './router'
import { FatalError } from './RouteStates'

export function App() {
  return (
    <ErrorBoundary fallback={(error) => <FatalError error={error} />}>
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider delayDuration={250} skipDelayDuration={150}>
            <RouterProvider router={router} />
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  )
}
